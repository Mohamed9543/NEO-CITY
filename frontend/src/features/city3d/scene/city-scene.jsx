import { useEffect, useMemo } from 'react';
import { Buildings, useBuildingParts } from '../buildings/buildings.jsx';
import { Beacons, Helipads, RooftopPlant, SolarPanels } from '../buildings/rooftops.jsx';
import { SensorMarkers } from '../infrastructure/markers.jsx';
import { ParkedCars, Streetlights, TrafficSignals } from '../infrastructure/street.jsx';
import { WindFarm } from '../infrastructure/wind-farm.jsx';
import { HazardZone, SelectionFrame } from '../interactions/selection-frame.jsx';
import { FieldOverlay } from '../layers/field-overlay.jsx';
import { Railway } from '../roads/rail.jsx';
import { Barriers, Bridges, Intersections, Roads } from '../roads/roads.jsx';
import { Vegetation } from '../vegetation/vegetation.jsx';
import { TrafficSim } from '../vehicles/traffic-sim.js';
import { Vehicles } from '../vehicles/vehicles.jsx';
import { River, Terrain } from './terrain.jsx';

// Everything in the world. Layers switch parts of it on and off; overlays recolour roads, buildings and air.
export function CityScene({ city, states, layers, paint, floors, field, zone, selected, hovered, onPick, onHover, quality, moving, wind }) {
  const shadows = quality.shadows > 0;
  const { shapes, roofs } = useBuildingParts(city.buildings, floors);
  const sim = useMemo(() => new TrafficSim(city, { capacity: quality.vehicles }), [city.roads, city.intersections, quality.vehicles]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!states) return; const first = !sim.wanted; sim.setStates(states); if (first) sim.fill(); }, [sim, states]);
  const is = (kind, item) => (item?.kind === kind ? item.code : null);
  const pick = { onPick, onHover, shadows };
  const station = city.buildings.find((b) => b.form === 'station');

  return (
    <>
      <Terrain city={city} shadows={shadows} />
      <River />
      <Bridges roads={city.roads} shadows={shadows} />
      {layers.roads && (
        <>
          <Roads roads={city.roads} intersections={city.intersections} assets={city.assets} overlay={paint?.roads} selected={is('road', selected)} hovered={is('road', hovered)} {...pick} />
          <Intersections intersections={city.intersections} selected={is('intersection', selected)} hovered={is('intersection', hovered)} {...pick} />
          <Barriers roads={city.roads} intersections={city.intersections} />
          <Railway rail={city.rail} stationX={station?.x ?? -400} moving={moving} shadows={shadows} />
          {quality.details && <Streetlights city={city} />}
          {quality.details && <ParkedCars city={city} shadows={shadows} />}
        </>
      )}
      {layers.buildings && (
        <>
          <Buildings shapes={shapes} overlay={paint?.buildings} selected={is('building', selected)} hovered={is('building', hovered)} {...pick} />
          <SolarPanels roofs={roofs} highlight={layers.energy} />
          <Helipads roofs={roofs} />
          {quality.details && <RooftopPlant roofs={roofs} />}
          <Beacons buildings={city.buildings} />
        </>
      )}
      {layers.green && <Vegetation city={city} density={quality.trees} shadows={shadows} />}
      {layers.traffic && layers.roads && <><Vehicles sim={sim} capacity={quality.vehicles} running={moving} beams={quality.details} />{quality.details && <TrafficSignals sim={sim} />}</>}
      <WindFarm bounds={city.bounds} wind={moving ? wind : 0} />
      {field && <FieldOverlay field={field} strength={field.strength} />}
      {zone && <HazardZone zone={zone} />}
      {layers.sensors && <SensorMarkers sensors={city.sensors} buildings={city.buildings} selected={is('sensor', selected)} {...pick} />}
      <SelectionFrame city={city} selected={selected} />
    </>
  );
}
