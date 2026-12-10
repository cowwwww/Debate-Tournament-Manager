import { build } from 'esbuild';
import assert from 'node:assert/strict';
const compiled = await build({ entryPoints: ['src/services/individualRegistration.ts'], bundle: true, write: false, format: 'esm' });
const { individualForm, individualColumnSource, isIndividualTournament } = await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
const fields = [
  { id: 'team_name', label: '队伍名称', required: true, type: 'text' },
  { id: 'contact_name', label: '领队姓名', required: true, type: 'text' },
  { id: 'contact_phone', label: '领队联系电话', required: true, type: 'phone' },
  { id: 'team_members', label: '队员信息', type: 'team_members', minTeamMembers: 4, maxTeamMembers: 12 },
];
const config = { fields, minTeamMembers: 4, maxTeamMembers: 12 };
assert.equal(isIndividualTournament({ playersPerTeam: 1 }), true);
assert.equal(isIndividualTournament({ playersPerTeam: 4, teamsize: '4' }), false);
const personal = individualForm(config);
assert.equal(personal.fields.some(f => f.id === 'team_name'), false);
assert.equal(personal.fields.find(f => f.id === 'contact_name').label, '参赛者姓名');
assert.equal(personal.maxTeamMembers, 1);
assert.equal(individualColumnSource('member_name', personal.fields), 'contact_name');
assert.equal(individualColumnSource('member_phone', personal.fields), 'contact_phone');
assert.equal(individualColumnSource('member_year', personal.fields), undefined);
const renamed = individualForm({ ...config, fields: fields.filter(f => f.id !== 'contact_name') });
assert.equal(individualColumnSource('member_name', renamed.fields), 'team_name');
assert.equal(renamed.fields.find(f => f.id === 'team_name').label, '参赛者姓名');
assert.equal(config.minTeamMembers, 4);
assert.equal(config.fields[0].label, '队伍名称');
console.log('Individual registration: 12 assertions passed');
