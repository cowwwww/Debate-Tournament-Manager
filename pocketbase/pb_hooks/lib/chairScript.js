function cues(people, context) {
  const a = people.filter(p => p.side === 'A').map(p => p.name).join('、');
  const b = people.filter(p => p.side === 'B').map(p => p.name).join('、');
  const judges = people.filter(p => p.role === 'judge');
  return [
    { key: 'recording', phase: 'before', label: '确认会议录制', text: '双方辩手及评委的试音已完成。请双方确认设备与网络状态正常。如发现明显计时错误，请当场及时提出。现在请确认会议录制已开启。', confirm: 'recording' },
    { key: 'introA', phase: 'before', label: '正方自我介绍', text: `欢迎来到${context.tournamentName || 'ADA 冬季线上辩论个人赛'}，${context.round || ''}，场次${context.code || ''}。本场采用一对一即兴赛制。正方选手是${a}，请正方进行自我介绍。`, targetSide: 'A' },
    { key: 'introB', phase: 'before', label: '反方自我介绍', text: `反方选手是${b}，请反方进行自我介绍。`, targetSide: 'B' },
    { key: 'rules', phase: 'before', label: '介绍评委与比赛规则', text: `本场评委是${judges.map(p => p.name + '老师').join('、')}。感谢各位评委的到来。请双方注意，时间到后立即停止发言，保持基本礼貌。接下来正式开始比赛。` },
  ];
}
module.exports = { cues };
