const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { loadScripts } = require('./test-helpers');
const preview = fs.readFileSync('planning2-live.js', 'utf8');
const centralTime = loadScripts(['time-utils.js']);
function extract(name){const start=preview.indexOf(`function ${name}`);assert.notEqual(start,-1,`${name} exists`);let depth=0,open=false;for(let i=start;i<preview.length;i++){if(preview[i]==='{'){depth++;open=true}else if(preview[i]==='}'&&--depth===0&&open)return preview.slice(start,i+1)}throw Error(name)}

test('central break threshold keeps exactly six hours break-free and applies the real rule above six hours',()=>{const context=vm.createContext({getBusinessRequiredBreakMinutes:centralTime.getBusinessRequiredBreakMinutes,getWorkedMinutesFromRange:centralTime.getWorkedMinutesFromRange});vm.runInContext(`${extract('recalculatePlanning2ShiftTimes')};this.recalculate=recalculatePlanning2ShiftTimes`,context);const exact=context.recalculate({type:'shift'},'09:00','15:00'),longer=context.recalculate({type:'shift'},'09:00','15:15');assert.equal(exact.pause,0);assert.equal(exact.breakMinutes,0);assert.equal(exact.minutes,centralTime.getWorkedMinutesFromRange('09:00','15:00',exact.pause));assert.equal(longer.pause,60);assert.equal(longer.breakMinutes,60);assert.equal(longer.minutes,centralTime.getWorkedMinutesFromRange('09:00','15:15',longer.pause))});
