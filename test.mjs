import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { compare } from './compare.mjs'

const flows = readdirSync('n8n').filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(readFileSync('n8n/' + f)))
const node = (flow, name) => flow.nodes.find(n => n.name === name).parameters
const run = (params, data, other = {}, iteration = 0) => {
  const items = json => ({ first: () => ({ json }), all: () => [{ json }] })
  return Function('$input', '$', '$runIndex', params.jsCode)(items(data), () => items(other), iteration)
}

const price = { spec_key: '720p', meter: 'seconds', currency: 'USD', input_mode: 'no_video', rate: '0.11555' }
const data = [
  { model_name: 'seedance-2-5', prices: [{ ...price, input_mode: 'with_video', rate: '0.13825' }, price] },
  { model_name: 'happywan', prices: [{ ...price, rate: '0.10', unit_size: '2', input_mode: 'all' }] }
]
test('the calculator makes one public GET and rounds after multiplying', () => {
  assert.equal(flows.length, 3)
  const [flow] = flows
  const requests = flow.nodes.filter(n => n.type.endsWith('.httpRequest'))
  assert.equal(requests.length, 1)
  assert.equal(requests[0].parameters.url, 'https://video-token.cc/api/pricing')
  assert.equal(requests[0].parameters.method, 'GET')
  assert.equal(requests[0].parameters.authentication, undefined)
  const rows = run(node(flow, 'Compare prices'), { data }).map(r => r.json)
  assert.deepEqual(rows, compare(data))
  assert.deepEqual(rows.map(r => r.batch_usd), [25, 57.78])
})
test('invalid inputs and absent rates never appear as free videos', () => {
  for (const bad of [{ clips: 0 }, { seconds: 3 }, { seconds: 5.5 }, { resolution: '8k' }])
    assert.throws(() => compare(data, bad))
  assert.throws(() => compare([], {}))
  assert.throws(() => compare([{ model_name: 'happywan', prices: [{ ...price, rate: '' }] }]))
})
for (const flow of flows) {
  test(flow.name + ' has a connected, manual graph with no stored credentials', () => {
    assert.equal(flow.active, false)
    const seen = new Set()
    function visit(name) {
      if (seen.has(name)) return
      seen.add(name)
      const current = flow.nodes.find(n => n.name === name)
      assert.ok(current)
      assert.equal(current.credentials, undefined)
      for (const edge of flow.connections[name]?.main.flat() || []) visit(edge.node)
    }
    visit('Start')
    assert.equal(seen.size, flow.nodes.filter(n => !n.type.endsWith('.stickyNote')).length)
  })
}
for (const flow of flows.slice(1)) {
  const native = flow.name.startsWith('HappyWan')
  const task = { task_id: 'test-123' }
  const wrap = (s, video_url) => native ? { output: { task_status: s.toUpperCase(), video_url } } : { status: s, video_url }
  const check = (s, url, i) => run(node(flow, 'Check status'), wrap(s, url), task, i)[0].json
  test(flow.name + ' submits only once, polls its own API and handles quotes', () => {
    const submit = node(flow, 'Submit')
    assert.equal(submit.method, 'POST')
    assert.equal(node(flow, 'Poll').method, 'GET')
    assert.ok(node(flow, 'Poll').url.startsWith('=https://video-token.cc' + (native ? '/api/v1/' : '/v1/') + 'tasks/'))
    assert.ok(submit.headerParameters.parameters.some(h => h.name === 'Idempotency-Key'))
    for (const name of ['Submit', 'Poll']) assert.equal(node(flow, name).genericAuthType, 'httpHeaderAuth')
    const settings = Object.fromEntries(node(flow, 'Settings').assignments.assignments.map(a => [a.name, a.value]))
    settings.prompt = 'A "blue" train\nIn motion'
    const body = JSON.parse(Function('$json', 'return ' + submit.jsonBody.slice(3, -2))(settings))
    assert.equal(body.model, native ? 'happywan' : 'seedance-2-5')
    assert.equal(native ? body.input.prompt : body.content[0].text, settings.prompt)
    assert.equal(native ? body.parameters.resolution : body.resolution, native ? '720P' : '720p')
    assert.deepEqual(run(node(flow, 'Task ID'), native ? { output: task } : task)[0].json, task)
    assert.throws(() => run(node(flow, 'Task ID'), {}))
    assert.deepEqual(flow.connections.Ready.main.map(o => o[0].node), ['Video URL', 'Wait 10s'])
    assert.equal(flow.connections['Wait 10s'].main[0][0].node, 'Poll')
  })
  test(flow.name + ' handles polling, success, failure and timeouts', () => {
    const url = 'https://example.org/test.mp4'
    assert.equal(check('pending').task_id, task.task_id)
    assert.equal(check('running').status, 'running')
    assert.equal(check('succeeded', url, 89).video_url, url)
    for (const s of ['failed', 'canceled', 'expired', 'unknown', 'succeeded']) assert.throws(() => check(s))
    assert.throws(() => check('running', undefined, 89), /90 checks/)
  })
}
