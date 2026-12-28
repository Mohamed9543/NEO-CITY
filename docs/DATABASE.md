# Database

MongoDB through Mongoose. Collections by purpose:

| Collections | Holds | Kept for |
|---|---|---|
| `cities`, `districts`, `buildings`, `roads`, `intersections`, `sensors`, `assets` | The city | Until archived; archiving keeps the record |
| `sensorreadings` | Raw sensor values, a time-series collection | 30 days |
| `trafficrecords`, `energyrecords`, `environmentrecords` | One row per district and hour | 120 days |
| `simulations`, `simulationresults` | What was run, and its frames and result | Until deleted |
| `alerts`, `notifications` | Incidents, and what each person was told | Alerts stay; notifications 30 days |
| `reports`, `aiconversations` | Stored reports and each person's conversations | Until deleted |
| `users`, `sessions`, `authtokens` | People and access | Sessions and tokens expire on their own |
| `loginattempts` | Password attempts, under a hash of email and address | 15 minutes |
| `auditlogs` | Who changed what | 400 days |

MongoDB TTL indexes do the expiry, so nothing depends on a job running.

## Choices that matter

- **High-volume data is separate.** Readings and hourly records never sit inside a sensor or district document, so no document grows without bound.
- **Simulation frames are separate** from the simulation, so lists stay small.
- **Hourly rows are unique** per city, district and hour. Backfilling twice, or from two servers, cannot double a value.
- **One open alert per cause.** A partial unique index on `dedupeKey` for open and acknowledged alerts stops repeats, and allows a new one after resolution.
- **Geospatial.** Buildings, intersections and sensors carry a GeoJSON point with a `2dsphere` index. The plan coordinates `x` and `z`, in metres, drive the 3D scene and the engines.
- **Nothing is exposed directly.** Responses pass through `present()`; password hashes and MFA secrets are excluded from queries unless a service asks for them by name.

## Synthetic history

The seed writes 35 days of hourly records and 48 hours of readings, computed by the same model that drives the live values. After downtime the API fills the missing hours at start. All of it derives from `SEED`, so the same seed and time give the same numbers.

```bash
npm run seed              # adds the city and accounts if they are missing
npm run seed -- --reset   # replaces the city; history, alerts and simulations are deleted
```
