import assert from 'node:assert/strict'
import test from 'node:test'
import {ticketIds} from './export.mjs'

test('exports approved tickets in encounter order', () => {
  assert.deepEqual(ticketIds([
    {id:'C', approved:true},
    {id:'A', approved:false},
    {id:'B', approved:true}
  ]), ['C','B'])
})
