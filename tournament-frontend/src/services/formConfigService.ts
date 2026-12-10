import pb from './pocketbase';
import type { RecordModel } from 'pocketbase';

export type FormFieldType =
  | 'text'
  | 'email'
  | 'phone'
  | 'number'
  | 'select'
  | 'textarea'
  | 'file'
  | 'checkbox'
  | 'date'
  | 'team_members'
  | 'judge_selection';

export interface FormField {
  id: string;
  type: FormFieldType;
  label: string;
  required: boolean;
  placeholder?: string;
  helpText?: string;
  validation?: string;
  options?: string[];
  minLength?: number;
  maxLength?: number;
  accept?: string; // For file uploads
  minTeamMembers?: number;
  maxTeamMembers?: number;
  allowJudgeSelection?: boolean;
  order: number;
}

export interface TeamMemberRole {
  id: string;
  label: string;
  required: boolean;
  maxCount?: number;
}

/** Columns collected for each team member on the public registration form (微信式报名). */
export interface MemberInfoField {
  id: string;
  label: string;
  type: 'text' | 'phone' | 'email' | 'textarea';
  required: boolean;
  placeholder?: string;
  order: number;
}

export interface FormConfig {
  id: string;
  tournamentId: string;
  title: string;
  description?: string;
  fields: FormField[];
  /** Per-member questions (school, 微信, etc.) shown on the registration link. */
  memberInfoFields: MemberInfoField[];
  teamMemberRoles: TeamMemberRole[];
  minTeamMembers: number;
  maxTeamMembers: number;
  allowJudgeSelection: boolean;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

const defaultFormConfig: FormConfig = {
  id: 'default',
  tournamentId: 'default',
  title: '赛事报名表',
  description: '请按照指定格式填写团队信息和成员信息',
  fields: [
    {
      id: 'team_name',
      type: 'text',
      label: '队伍名称',
      required: true,
      placeholder: '请输入队伍名称（如：橙子酱队）',
      minLength: 2,
      maxLength: 50,
      order: 1,
    },
    {
      id: 'team_members',
      type: 'team_members',
      label: '队员信息（按格式填写）',
      required: true,
      helpText: '格式：姓名,学校,年级,联系方式,经验描述（如有）。例如：张三,清华大学,2023级,13800138000,辩论经验丰富',
      minTeamMembers: 4,
      maxTeamMembers: 12,
      order: 2,
    },
    {
      id: 'judge_selection',
      type: 'judge_selection',
      label: '随队评委（可选）',
      required: false,
      helpText: '如果队伍中有成员担任评委，请提供其详细信息和比赛经验',
      allowJudgeSelection: true,
      order: 3,
    },
    {
      id: 'contact_name',
      type: 'text',
      label: '领队姓名',
      required: true,
      placeholder: '队伍负责人姓名',
      order: 4,
    },
    {
      id: 'contact_phone',
      type: 'phone',
      label: '领队联系电话',
      required: true,
      placeholder: '13800138000',
      order: 5,
    },
    {
      id: 'contact_wechat',
      type: 'text',
      label: '领队微信号',
      required: true,
      placeholder: '微信号',
      order: 6,
    },
    {
      id: 'school',
      type: 'text',
      label: '领队学校',
      required: true,
      placeholder: '领队所在学校',
      order: 7,
    },
    {
      id: 'experience',
      type: 'textarea',
      label: '队伍参赛经验',
      required: false,
      placeholder: '请简要描述团队的参赛经验和成绩',
      maxLength: 1000,
      order: 8,
    },
    {
      id: 'documents',
      type: 'file',
      label: '证件照片',
      required: false,
      accept: '.jpg,.jpeg,.png',
      helpText: '请上传学生证或身份证照片',
      order: 9,
    },
    {
      id: 'resumes',
      type: 'file',
      label: '随评履历证明',
      required: false,
      accept: '.jpg,.jpeg,.png,.pdf',
      helpText: '如果有随评，请上传其履历和评赛经验证明',
      order: 10,
    },
    {
      id: 'additional_notes',
      type: 'textarea',
      label: '备注',
      required: false,
      placeholder: '其他需要说明的信息',
      maxLength: 500,
      order: 11,
    },
  ],
  memberInfoFields: [
    { id: 'member_name', label: '姓名', type: 'text', required: true, placeholder: '队员姓名', order: 1 },
    { id: 'member_school', label: '学校', type: 'text', required: false, placeholder: '学校全称', order: 2 },
    { id: 'member_year', label: '年级', type: 'text', required: false, placeholder: '如 2023级', order: 3 },
    { id: 'member_wechat', label: '微信号', type: 'text', required: false, placeholder: '选填', order: 4 },
    { id: 'member_phone', label: '手机', type: 'phone', required: false, placeholder: '选填', order: 5 },
  ],
  teamMemberRoles: [
    {
      id: 'leader',
      label: '领队',
      required: true,
      maxCount: 1,
    },
    {
      id: 'accompanying_judge',
      label: '随评',
      required: false,
      maxCount: 2,
    },
    {
      id: 'member',
      label: '队员',
      required: true,
      maxCount: 10,
    },
  ],
  minTeamMembers: 4,
  maxTeamMembers: 12,
  allowJudgeSelection: true,
  isActive: true,
  createdAt: '2025-12-01',
  updatedAt: '2025-12-01',
};

/** Normalize legacy labels when loading from PocketBase. */
function normalizeFormFields(fields: FormField[]): FormField[] {
  return fields
    .filter((f) => f.id !== 'category')
    .map((f) => {
      if (f.id === 'school' && f.label === '主要学校') {
        return { ...f, label: '领队学校', placeholder: f.placeholder || '领队所在学校' };
      }
      return f;
    });
}

const mapRecord = (record: RecordModel): FormConfig => ({
  id: record.id || 'default',
  tournamentId: record.tournamentId || 'default',
  title: record.title || '团队报名表',
  description: record.description || '',
  fields: normalizeFormFields(record.fields || defaultFormConfig.fields),
  memberInfoFields: Array.isArray(record.memberInfoFields)
    ? record.memberInfoFields
    : defaultFormConfig.memberInfoFields,
  teamMemberRoles: record.teamMemberRoles || defaultFormConfig.teamMemberRoles,
  minTeamMembers: record.minTeamMembers ?? 4,
  maxTeamMembers: record.maxTeamMembers ?? 12,
  allowJudgeSelection: record.allowJudgeSelection ?? true,
  isActive: record.isActive ?? true,
  createdAt: record.created || '',
  updatedAt: record.updated || '',
});

export const getFormConfig = async (tournamentId: string): Promise<FormConfig> => {
  if (tournamentId === 'default') return defaultFormConfig;

  try {
    const records = await pb.collection('form_configs').getFullList({
      filter: `tournamentId="${tournamentId}"`, sort: '-updated,id',
    });

    if (records.length > 0) {
      return mapRecord(records[0]);
    }

    // Return default config without creating - will be created when explicitly saved
    return { ...defaultFormConfig, tournamentId };
  } catch (error) {
    console.error('Error getting form config:', error);
    throw new Error('无法读取赛事报名表，请刷新重试');
  }
};

export const createFormConfig = async (
  config: Omit<FormConfig, 'id' | 'createdAt' | 'updatedAt'>
): Promise<FormConfig> => {
  try {
    const record = await pb.collection('form_configs').create(config);
    return mapRecord(record);
  } catch (error) {
    console.error('Error creating form config:', error);
    throw new Error('Failed to create form configuration');
  }
};

export const updateFormConfig = async (id: string, config: Partial<FormConfig>): Promise<void> => {
  try {
    if (id === 'default') {
      // For default config, just return success since it's static
      return;
    }

    await pb.collection('form_configs').update(id, config);
  } catch (error) {
    console.error('Error updating form config:', error);
    throw new Error('Failed to update form configuration');
  }
};

export const getDefaultFormConfig = (): FormConfig => defaultFormConfig;

/** Remove spaces/dashes/parens and optional +86 / 86 prefix before validating. */
export function normalizePhoneInput(raw: string): string {
  let s = String(raw).trim().replace(/[\s\-–—().・\u00a0]/g, '');
  if (s.startsWith('+86')) s = s.slice(3);
  else if (s.startsWith('0086')) s = s.slice(4);
  else if (/^861[3-9]\d{9}$/.test(s)) s = s.slice(2);
  return s;
}

function isValidPhoneInput(raw: string): boolean {
  const s = normalizePhoneInput(raw);
  if (!s) return false;
  if (/^1[3-9]\d{9}$/.test(s)) return true;
  const digits = s.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export const validateFormField = (field: FormField, value: string | unknown[] | null | undefined): string | null => {
  if (field.required && (!value || (Array.isArray(value) && value.length === 0))) {
    return `${field.label}不能为空`;
  }

  if (value && field.minLength && value.length < field.minLength) {
    return `${field.label}长度不能少于${field.minLength}个字符`;
  }

  if (value && field.maxLength && value.length > field.maxLength) {
    return `${field.label}长度不能超过${field.maxLength}个字符`;
  }

  if (field.type === 'email' && value) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(String(value))) {
      return '邮箱格式不正确';
    }
  }

  if (field.type === 'phone' && value) {
    if (!isValidPhoneInput(String(value))) {
      return '电话格式不正确（支持大陆11位手机号，或 7–15 位数字；可含 +86、空格、横线）';
    }
  }

  if (field.type === 'team_members' && value) {
    const members = Array.isArray(value) ? value : [];
    if (field.minTeamMembers && members.length < field.minTeamMembers) {
      return `队伍成员不能少于${field.minTeamMembers}人`;
    }
    if (field.maxTeamMembers && members.length > field.maxTeamMembers) {
      return `队伍成员不能超过${field.maxTeamMembers}人`;
    }
  }

  return null;
};

/**
 * Field groups in the same order as the public registration page:
 * standard fields → judge (if enabled) → team_members block.
 */
export function getRegistrationFieldGroups(config: FormConfig | null): {
  standard: FormField[];
  judge: FormField[];
  team: FormField[];
} {
  if (!config) {
    return { standard: [], judge: [], team: [] };
  }
  const sorted = [...config.fields]
    .filter((f) => f.id !== 'category')
    .sort((a, b) => a.order - b.order);
  return {
    standard: sorted.filter((f) => f.type !== 'team_members' && f.type !== 'judge_selection'),
    judge: sorted.filter((f) => f.type === 'judge_selection'),
    team: sorted.filter((f) => f.type === 'team_members'),
  };
}

/** Flat list for preview UI (matches `RegisterTournament` render order). */
export function getRegistrationFormDisplayFields(config: FormConfig | null): FormField[] {
  const { standard, judge, team } = getRegistrationFieldGroups(config);
  if (!config) return [];
  const out = [...standard];
  if (config.allowJudgeSelection) out.push(...judge);
  out.push(...team);
  return out;
}

export const validateTeamComposition = (
  members: Array<{ name: string; role: string }>,
  roles: TeamMemberRole[]
): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];
  const roleCounts: Record<string, number> = {};

  // Count members by role
  members.forEach((member) => {
    roleCounts[member.role] = (roleCounts[member.role] || 0) + 1;
  });

  // Validate required roles and counts
  roles.forEach((role) => {
    const count = roleCounts[role.id] || 0;

    if (role.required && count === 0) {
      errors.push(`必须至少有1名${role.label}`);
    }

    if (role.maxCount && count > role.maxCount) {
      errors.push(`${role.label}不能超过${role.maxCount}人`);
    }
  });

  return { isValid: errors.length === 0, errors };
};
