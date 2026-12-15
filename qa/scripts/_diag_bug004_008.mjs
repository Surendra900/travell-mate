import { openGtfsDb } from '../../server/services/gtfsService.js'
import { heuristicParseQuery, resolveCityAlias } from '../../server/adapters/aiProvider.js'

const db = openGtfsDb()
console.log('GTFS pickup/drop_off distribution:', db.prepare('SELECT pickup_type, drop_off_type, COUNT(*) c FROM stop_times WHERE feed_id=\'indian-railways\' GROUP BY 1,2').all())

// Trace why "trains to Patna next Friday" returned Hyderabad!
console.log('Trace resolveCityAlias(""):', JSON.stringify(resolveCityAlias('')))
console.log('Trace resolveCityAlias("train"):', JSON.stringify(resolveCityAlias('train')))
console.log('Trace heuristicParseQuery("trains to Patna"):', JSON.stringify(heuristicParseQuery('trains to Patna')))
console.log('Trace heuristicParseQuery("to Patna next Friday"):', JSON.stringify(heuristicParseQuery('to Patna next Friday')))
