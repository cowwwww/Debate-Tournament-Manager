import type { FormConfig, FormField } from './formConfigService';
import type { Tournament } from './tournamentService';

export const isIndividualTournament = (tournament: Tournament | null) =>
  !!tournament && (tournament.playersPerTeam === 1 || tournament.teamsize?.trim() === '1');

export function individualColumnSource(column: string, fields: FormField[]): string | undefined {
  const aliases: Record<string, string[]> = {
    member_name: ['contact_name', 'participant_name', 'name', 'team_name'],
    member_school: ['school'], member_phone: ['contact_phone', 'contact', 'phone'],
    member_contact: ['contact_phone', 'contact', 'phone'], member_wechat: ['contact_wechat', 'wechat'],
    member_year: ['year'], member_experience: ['experience'],
  };
  return (aliases[column] || [column]).find(id => fields.some(field => field.id === id && field.type !== 'team_members'));
}

export function individualForm(config: FormConfig): FormConfig {
  const nameSource = individualColumnSource('member_name', config.fields);
  return { ...config, minTeamMembers: 1, maxTeamMembers: 1, fields: config.fields
    .filter(field => field.id !== 'team_name' || nameSource === 'team_name')
    .map(field => ({ ...field,
      label: field.id === nameSource ? '参赛者姓名' : field.label.replace(/领队|队长/g, '参赛者').replace(/队伍参赛|团队参赛/g, '个人参赛'),
      placeholder: field.id === nameSource ? '请输入本人姓名' : field.placeholder?.replace(/领队|队长|队员/g, '参赛者').replace(/团队|队伍/g, '个人'),
      minTeamMembers: field.type === 'team_members' ? 1 : field.minTeamMembers,
      maxTeamMembers: field.type === 'team_members' ? 1 : field.maxTeamMembers,
    })) };
}
