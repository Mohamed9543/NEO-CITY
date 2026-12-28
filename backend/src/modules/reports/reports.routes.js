import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import { paginate, present, findByRef } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { badRequest } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { dateRange, pageQuery, ref, refParams } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { byDistrict, resolvePeriod, series, totals } from '../analytics/series.js';
import { CATALOG } from '../simulations/catalog.js';
import { Simulation } from '../simulations/simulation.models.js';

const { Schema } = mongoose;
const TYPES = ['traffic', 'energy', 'environment', 'infrastructure', 'simulation'];
const Report = mongoose.model('Report', new Schema({
  code: { type: String, unique: true, required: true },
  type: { type: String, enum: TYPES, index: true }, title: String,
  period: { from: Date, to: Date, district: String },
  summary: [new Schema({ label: String, value: String }, { _id: false })],
  columns: [String], rows: [[Schema.Types.Mixed]], // bounded: at most 200 rows
  createdBy: Schema.Types.ObjectId, createdByName: String,
}, { timestamps: true }));

const n = (v, d = 0) => (v === undefined || v === null ? 'n/a' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v) => `${n(v * 100, 1)}%`;
const DOMAIN = {
  traffic: {
    columns: ['Average vehicles', 'Average speed (km/h)', 'Congestion (%)', 'Volume (veh/h)'],
    row: (t) => [t.vehicles, t.averageSpeed, Number((t.congestion * 100).toFixed(1)), t.volume],
    summary: (t) => [['Average vehicles on the network', n(t.vehicles)], ['Average speed', `${n(t.averageSpeed, 1)} km/h`], ['Average congestion', pct(t.congestion)]],
  },
  energy: {
    columns: ['Demand (kWh)', 'Solar (kWh)', 'Renewable (kWh)', 'Renewable share (%)', 'Emissions (kg CO2e)'],
    row: (t) => [t.demandKwh, t.solarKwh, t.renewableKwh, Number((t.renewableRatio * 100).toFixed(1)), t.emissionsKg],
    summary: (t) => [['Total demand', `${n(t.demandKwh / 1000, 1)} MWh`], ['Renewable share', pct(t.renewableRatio)], ['Estimated emissions', `${n(t.emissionsKg / 1000, 1)} t CO2e`]],
  },
  environment: {
    columns: ['AQI', 'PM2.5 (µg/m³)', 'PM10 (µg/m³)', 'CO2 (ppm)', 'Noise (dB)', 'Temperature (°C)'],
    row: (t) => [t.aqi, t.pm25, t.pm10, t.co2, t.noise, t.temperature],
    summary: (t) => [['Average AQI', n(t.aqi)], ['Average PM2.5', `${n(t.pm25, 1)} µg/m³`], ['Average noise', `${n(t.noise, 1)} dB(A)`]],
  },
};

async function build({ type, simulation: simulationRef, ...range }) {
  const city = twin.require();
  const names = Object.fromEntries(city.districts.map((d) => [d.code, d.name]));
  if (DOMAIN[type]) {
    const period = resolvePeriod(range);
    const spec = DOMAIN[type];
    const [total, districts, trend] = await Promise.all([totals(type, period), byDistrict(type, period), series(type, period)]);
    if (!total) throw badRequest('There are no records in that period. Choose different dates.');
    return {
      title: `${type[0].toUpperCase()}${type.slice(1)} report`, period,
      summary: [...spec.summary(total), ['Scope', period.district ? names[period.district] : 'All districts']],
      columns: ['Period', ...spec.columns],
      rows: [
        ...(period.district ? [] : districts.map((d) => [names[d.district], ...spec.row(d)])),
        ...trend.points.slice(-190).map((p) => [trend.unit === 'day' ? p.at.toISOString().slice(0, 10) : p.at.toISOString().slice(0, 16).replace('T', ' '), ...spec.row(p)]),
      ],
    };
  }
  if (type === 'infrastructure') {
    const own = (list, d) => list.filter((x) => x.district === d);
    const districts = city.districts.filter((d) => !range.district || d.code === range.district);
    const scoped = (list) => list.filter((x) => !range.district || x.district === range.district);
    return {
      title: 'Infrastructure report', period: { from: new Date(), to: new Date(), district: range.district },
      summary: [['Buildings', n(scoped(city.buildings).length)], ['Road segments', n(scoped(city.roads).length)], ['Bridges', n(scoped(city.roads).filter((r) => r.isBridge).length)], ['Sensors online', `${scoped(city.sensors).filter((s) => s.status === 'online').length} of ${scoped(city.sensors).length}`]],
      columns: ['District', 'Buildings', 'Floor area (m²)', 'Average efficiency', 'Solar (kW)', 'Roads', 'Roads restricted or closed', 'Sensors', 'Sensors offline'],
      rows: districts.map((d) => {
        const b = own(city.buildings, d.code);
        const r = own(city.roads, d.code);
        const s = own(city.sensors, d.code);
        return [d.name, b.length, b.reduce((t, x) => t + x.grossArea, 0), Number((b.reduce((t, x) => t + x.efficiency, 0) / Math.max(1, b.length)).toFixed(2)), b.reduce((t, x) => t + x.solarKw, 0), r.length, r.filter((x) => x.status !== 'open').length, s.length, s.filter((x) => x.status === 'offline').length];
      }),
    };
  }
  if (!simulationRef) throw badRequest('Choose a simulation for this report.');
  const simulation = await findByRef(Simulation, simulationRef, 'Simulation');
  if (simulation.status !== 'completed') throw badRequest('Only completed simulations can be reported.');
  return {
    title: `Simulation report: ${simulation.name}`, period: { from: simulation.startedAt, to: simulation.finishedAt },
    summary: [['Type', CATALOG[simulation.type].label], ['Simulation', simulation.code], ['Engine version', simulation.engineVersion], ['Random seed', String(simulation.randomSeed)], ...Object.entries(simulation.params).map(([k, v]) => [CATALOG[simulation.type].params.find((p) => p.key === k)?.label ?? k, Array.isArray(v) ? v.join(', ') || 'None' : String(v ?? 'None')])],
    columns: ['Indicator', 'Unit', 'Baseline', 'Scenario', 'Change'],
    rows: simulation.summary.map((s) => [s.label, s.unit ?? '', s.baseline ?? '', s.scenario, s.baseline === undefined || s.baseline === null ? '' : Number((s.scenario - s.baseline).toFixed(3))]),
  };
}

// A leading = + - @ would be run as a formula by spreadsheet apps.
export function csvCell(value) {
  if (typeof value === 'number') return String(value);
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const NOTE = 'Synthetic data generated by the NEO CITY model. Not a measurement of any real place.';

function toCsv(report) {
  const lines = [[report.title], [NOTE], ['Generated', report.createdAt.toISOString()], [], ...report.summary.map((s) => [s.label, s.value]), [], report.columns, ...report.rows];
  return `\uFEFF${lines.map((line) => line.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function writePdf(report, res) {
  const doc = new PDFDocument({ size: 'A4', layout: report.columns.length > 6 ? 'landscape' : 'portrait', margin: 44, bufferPages: true, info: { Title: report.title, Author: 'NEO CITY' } });
  doc.pipe(res);
  const width = doc.page.width - 88;
  const bottom = () => doc.page.height - 64;
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#0B1220').text(report.title);
  doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('#5A6B80').text(`${report.code}   Generated ${report.createdAt.toISOString().slice(0, 16).replace('T', ' ')} UTC by ${report.createdByName}`);
  doc.text(NOTE).moveDown(1);
  for (const { label, value } of report.summary) {
    if (doc.y > bottom()) doc.addPage();
    const y = doc.y;
    doc.font('Helvetica').fontSize(10).fillColor('#5A6B80').text(label, 44, y, { width: width * 0.45 });
    const labelEnd = doc.y;
    doc.font('Helvetica-Bold').fillColor('#0B1220').text(value, 44 + width * 0.45, y, { width: width * 0.55 });
    doc.y = Math.max(doc.y, labelEnd) + 3;
  }
  doc.moveDown(1);
  const first = width * 0.24;
  const rest = (width - first) / (report.columns.length - 1);
  const line = (cells, bold) => {
    const font = bold ? 'Helvetica-Bold' : 'Helvetica';
    doc.font(font).fontSize(8);
    const height = Math.max(...cells.map((c, i) => doc.heightOfString(String(c ?? ''), { width: (i ? rest : first) - 6 }))) + 7;
    if (doc.y + height > bottom()) {
      doc.addPage();
      if (!bold) line(report.columns, true);
      doc.font(font).fontSize(8);
    }
    const y = doc.y;
    if (bold) doc.rect(44, y, width, height).fill('#E8EDF4');
    cells.forEach((cell, i) => {
      const text = typeof cell === 'number' ? cell.toLocaleString('en-GB', { maximumFractionDigits: 3 }) : String(cell ?? '');
      doc.fillColor('#0B1220').text(text, 44 + (i ? first + (i - 1) * rest : 0) + 3, y + 4, { width: (i ? rest : first) - 6, align: i && typeof cell === 'number' ? 'right' : 'left' });
    });
    doc.moveTo(44, y + height).lineTo(44 + width, y + height).lineWidth(0.4).strokeColor('#C9D3E0').stroke();
    doc.y = y + height;
  };
  line(report.columns, true);
  for (const row of report.rows) line(row, false);
  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(8).fillColor('#5A6B80').text(`NEO CITY   ${i + 1} / ${count}`, 44, doc.page.height - 36, { width, align: 'right', lineBreak: false });
  }
  doc.end();
}

const download = (format, contentType, write) => ({
  method: 'get', path: `/:id/export.${format}`, permission: 'reports:read', raw: true, limit: { max: 30 }, summary: `Download as ${format.toUpperCase()}`, params: refParams,
  handler: async (req, res) => {
    const report = await findByRef(Report, req.input.params.id, 'Report');
    await audit(req, 'report.exported', report.code, { format });
    res.set({ 'content-type': contentType, 'content-disposition': `attachment; filename="${report.code}.${format}"`, 'cache-control': 'no-store' });
    write(report, res);
  },
});

export default defineRoutes('/reports', 'Reports', [
  { method: 'get', path: '/', permission: 'reports:read', summary: 'List reports', query: z.object({ ...pageQuery, type: z.enum(TYPES).optional() }), handler: (req) => { const { page, limit, type } = req.input.query; return paginate(Report, type ? { type } : {}, { page, limit, select: '-rows' }); } },
  {
    method: 'post', path: '/', permission: 'reports:create', status: 201, limit: { max: 20 }, summary: 'Generate a report from stored records', body: z.object({ type: z.enum(TYPES), simulation: ref.optional(), ...dateRange }),
    handler: async (req) => {
      const { type } = req.input.body;
      const report = await Report.create({ ...(await build(req.input.body).then((r) => ({ ...r, summary: r.summary.map(([label, value]) => ({ label, value })) }))), type, code: `RPT-${Date.now().toString(36).toUpperCase()}`, createdBy: req.user._id, createdByName: req.user.name });
      await audit(req, 'report.created', report.code, { type });
      return present(report);
    },
  },
  { method: 'get', path: '/:id', permission: 'reports:read', summary: 'Report detail', params: refParams, handler: async (req) => present(await findByRef(Report, req.input.params.id, 'Report')) },
  download('csv', 'text/csv; charset=utf-8', (report, res) => res.send(toCsv(report))),
  download('pdf', 'application/pdf', writePdf),
]);
export { Report };
