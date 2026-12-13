import { pathToFileURL } from 'node:url'
// This function also runs in the n8n Code node. Keep it dependency-free.
export function compare(data, { clips = 100, seconds = 5, resolution = '720p' } = {}) {
  if (!Array.isArray(data)) throw Error('Expected a VideoToken pricing catalog.')
  if (!Number.isInteger(clips) || clips < 1 || clips > 1000000)
    throw Error('Choose an integer between 1 and 1,000,000 clips.')
  if (!Number.isInteger(seconds) || seconds < 4 || seconds > 30)
    throw Error('Choose 4 to 30 whole seconds for this comparison.')
  if (!['480p', '720p', '1080p'].includes(resolution))
    throw Error('Use 480p, 720p or 1080p.')

  const models = ['happywan', 'seedance-2-5', 'seedance-2-5-flash', 'wan3.0-video']
  const result = []
  for (const model of models) {
    const prices = data.find(m => m.model_name === model)?.prices ?? []
    const price = prices.find(p => p.spec_key === resolution && p.meter === 'seconds'
      && p.currency === 'USD' && ['all', 'no_video'].includes(p.input_mode))
    if (!price) continue
    const unit = Number(price.unit_size ?? 1)
    const rate = Number(price.rate) / unit
    if (!(unit > 0 && rate > 0 && Number.isFinite(rate))) throw Error('Invalid rate for ' + model)
    // Round the batch once, half up. Rates are quoted to at most six decimal places.
    const micros = Math.round(rate * 1e6)
    if (micros < 1 || Math.abs(rate * 1e6 - micros) > 0.00001)
      throw Error('Unexpected price precision for ' + model)
    const total = micros * clips * seconds
    if (!Number.isSafeInteger(total)) throw Error('Use a smaller batch.')
    result.push({ model, resolution, seconds, clips, usd_per_second: rate,
      batch_usd: Math.round(total / 10000) / 100 })
  }
  if (!result.length) throw Error('No matching per-second rates. Check the pricing catalog.')
  return result.sort((a, b) => a.usd_per_second - b.usd_per_second)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [count = '100', duration = '5', resolution = '720p', ...extra] = process.argv.slice(2)
    if (extra.length) throw Error('Usage: node compare.mjs [clips] [seconds] [resolution]')
    const response = await fetch('https://video-token.cc/api/pricing', { signal: AbortSignal.timeout(15000) })
    if (!response.ok) throw Error('Pricing API returned HTTP ' + response.status)
    const { data } = await response.json()
    const rows = compare(data, { clips: Number(count), seconds: Number(duration), resolution })
    console.table(rows)
    console.log('Estimates in USD for text-to-video, one take per clip. Only available rates are shown.')
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
