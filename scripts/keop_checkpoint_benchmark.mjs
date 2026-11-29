// Internal stdin/stdout companion for keop_checkpoint_benchmark.py.
// No filesystem writes, network, credentials or live application state.
import { readFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { planCheckpointDelta } from '../src/lib/boardCheckpointDelta.js'

const { rows, repeats, sessionId, revision } = JSON.parse(readFileSync(0, 'utf8'))
const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8')
const median = values => {
  values.sort((a,b) => a-b)
  const middle = Math.floor(values.length / 2)
  return values.length % 2 ? values[middle] : (values[middle-1]+values[middle])/2
}
const results = rows.map(({name,base,next,token}) => {
  const timings = []
  let delta = null
  for (let i=0; i<repeats; i++) {
    const started = performance.now()
    // Model controller's detached wire snapshot as well as actual planner.
    const submitted = JSON.parse(JSON.stringify(next))
    delta = token ? planCheckpointDelta(base,submitted,{sessionId,revision,baseToken:token}) : null
    timings.push(performance.now()-started)
  }
  const full = {snapshot:next,expected_revision:revision}
  const experimental = delta ? {delta} : {...full,request_base:true}
  return {name,delta,full_bytes:bytes(full),request_bytes:bytes(experimental),
    planner_ms: Number(median(timings).toFixed(3))}
})
process.stdout.write(JSON.stringify(results))
