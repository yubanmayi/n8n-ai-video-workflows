import { writeFileSync } from 'node:fs'
import { compare } from './compare.mjs'

const base = 'https://video-token.cc'
const headers = { authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth' }
const options = { timeout: 30000 }
const versions = { manualTrigger: 1, stickyNote: 1, set: 3.4, httpRequest: 4.2, code: 2, wait: 1.1, if: 2.2 }
function flow(name) {
  const nodes = [], connections = {}
  function add(name, type, x, parameters = {}, y = 0) {
    nodes.push({ name, id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      type: 'n8n-nodes-base.' + type, typeVersion: versions[type], position: [x, y], parameters })
  }
  function config(values) {
    const assignments = Object.entries(values).map(([name, value]) => ({ id: 'input-' + name, name, value, type: typeof value }))
    add('Settings', 'set', 220, { assignments: { assignments }, options: {} })
  }
  function link(from, ...outputs) {
    connections[from] = { main: outputs.map(node => [{ node, type: 'main', index: 0 }]) }
  }
  function save(file) {
    const body = { name, nodes, connections, active: false, settings: { executionOrder: 'v1' }, pinData: {} }
    writeFileSync('n8n/' + file + '.json', JSON.stringify(body, null, 2) + '\n')
  }
  add('Start', 'manualTrigger', 0)
  link('Start', 'Settings')
  return { add, config, link, save }
}

function calculator() {
  const { add, config, link, save } = flow('AI video cost calculator | HappyWan, Seedance and Wan')
  add('Start here', 'stickyNote', -35, {
    content: '## How much will a batch cost?\nNo key or payment needed. Edit **Settings**, run the workflow and open **Compare prices** in table view. Only a public GET request is sent.\n\n[Explore pricing](https://video-token.cc/tools/ai-video-api-cost-calculator?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=calculator)',
    width: 870, height: 175, color: 4
  }, -215)
  config({ clips: 100, seconds: 5, resolution: '720p' })
  add('Live prices', 'httpRequest', 460, { method: 'GET', url: base + '/api/pricing', options })
  add('Compare prices', 'code', 700, {
    jsCode: compare.toString() + "\nreturn compare($input.first().json.data, $('Settings').first().json).map(json => ({ json }))"
  })
  link('Settings', 'Live prices')
  link('Live prices', 'Compare prices')
  save('01-compare-costs')
}

function parseTask(response, native) {
  const id = native ? response.output?.task_id : response.task_id
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]+$/.test(id))
    throw Error('Missing or unexpected task ID. Check the submission before starting another job.')
  return { task_id: id }
}

function check(response, taskId, attempt, native) {
  const status = String(native ? response.output?.task_status : response.status).toLowerCase()
  if (status === 'succeeded') {
    const url = response.video_url || response.output?.video_url || response.content?.video_url
    if (typeof url !== 'string' || !/^https:\/\//i.test(url))
      throw Error('Missing HTTPS video URL for ' + taskId)
    return { task_id: taskId, status, video_url: url }
  }
  if (!['pending', 'running', 'queued', 'in_progress'].includes(status))
    throw Error('Check task ' + taskId + ' before resubmitting. Status was ' + status)
  if (attempt >= 90)
    throw Error('Stopped polling ' + taskId + ' after 90 checks. The task may still finish. Check its status before resubmitting.')
  return { task_id: taskId, status }
}

function generate(native) {
  const model = native ? 'HappyWan' : 'Seedance 2.5'
  const { add, config, link, save } = flow(model + ' | Text to video with VideoToken')
  add('Before you run', 'stickyNote', -40, {
    content: '## One manual run submits one paid ' + model + ' job\n1. Create a Header Auth credential named Authorization with value Bearer followed by a space and your API key.\n2. Select it in **Submit** and **Poll**. Keep secrets out of the JSON.\n3. Edit **Settings** and run once. Read the MP4 link in **Video URL**.\n\n[Check rates before generating](https://video-token.cc/models/' + (native ? 'happywan' : 'seedance-2-5') + '?utm_source=github&utm_medium=referral&utm_campaign=n8n_video&utm_content=' + (native ? 'happywan' : 'seedance') + ')',
    width: 865, height: 215, color: 5
  }, -250)
  config({ prompt: 'Macro shot of a clear glass orange unfolding into twelve crystal segments, warm light on a charcoal tabletop, slow camera push in, no lettering.', resolution: '720p', duration: 5, ratio: '16:9' })
  const api = native ? '/api/v1' : '/v1'
  const parameters = [{ name: 'Idempotency-Key', value: "={{ 'vt-" + (native ? 'hw' : 'sd') + "-' + $workflow.id + '-' + $execution.id }}" }]
  if (native) parameters.push({ name: 'X-DashScope-Async', value: 'enable' })
  const jsonBody = native
    ? "={{ JSON.stringify({ model: 'happywan', input: { prompt: $json.prompt }, parameters: { resolution: $json.resolution.toUpperCase(), duration: $json.duration, ratio: $json.ratio, audio: true } }) }}"
    : "={{ JSON.stringify({ model: 'seedance-2-5', content: [{ type: 'text', text: $json.prompt }], resolution: $json.resolution, duration: $json.duration, ratio: $json.ratio, generate_audio: true }) }}"
  add('Submit', 'httpRequest', 460, {
    method: 'POST', url: base + api + (native ? '/services/aigc/video-generation/video-synthesis' : '/videos/generations'),
    ...headers, sendHeaders: true, headerParameters: { parameters }, sendBody: true, specifyBody: 'json', jsonBody, options
  })
  add('Task ID', 'code', 680, { jsCode: parseTask.toString() + '\nreturn [{ json: parseTask($input.first().json, ' + native + ') }]' })
  add('Wait 10s', 'wait', 920, { amount: 10, unit: 'seconds' })
  add('Poll', 'httpRequest', 1140, { method: 'GET', ...headers,
    url: '=' + base + api + '/tasks/{{ $json.task_id }}', options })
  add('Check status', 'code', 1360, { jsCode: check.toString() + "\nreturn [{ json: check($input.first().json, $('Task ID').first().json.task_id, $runIndex + 1, " + native + ') }]' })
  add('Ready', 'if', 1580, {
    conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 },
      conditions: [{ id: 'success', leftValue: '={{ $json.status }}', rightValue: 'succeeded', operator: { type: 'string', operation: 'equals' } }],
      combinator: 'and' }, options: {}
  })
  add('Video URL', 'code', 1810, { jsCode: 'return $input.all()' }, -85)
  link('Settings', 'Submit')
  link('Submit', 'Task ID')
  link('Task ID', 'Wait 10s')
  link('Wait 10s', 'Poll')
  link('Poll', 'Check status')
  link('Check status', 'Ready')
  link('Ready', 'Video URL', 'Wait 10s')
  save(native ? '02-happywan-text-to-video' : '03-seedance-2-5-text-to-video')
}

calculator()
generate(true)
generate(false)
