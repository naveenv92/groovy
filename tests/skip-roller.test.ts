import {test} from 'node:test';
import assert from 'node:assert/strict';
import {skipIntervals} from '../src/skip-roller';

test('skip rollers offer ordered presets and preserve existing custom intervals',()=>{
  assert.deepEqual(skipIntervals(15),[5,10,15,20,30,45,60,90,120]);
  assert.deepEqual(skipIntervals(17),[5,10,15,17,20,30,45,60,90,120]);
  assert.equal(skipIntervals(120).filter(value=>value===120).length,1);
  for(const value of [0,121,NaN,1.5])assert.deepEqual(skipIntervals(value),[5,10,15,20,30,45,60,90,120]);
});
