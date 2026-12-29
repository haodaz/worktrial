// Chinese / English switch for the interface. English is the source; Chinese is looked up here.
// What the model wrote (tasks, reasons, quotes) is left in the language it was written in.
const ZH = {
  // desk
  'New conversation': '新对话', 'Desk': '案头', 'Submissions': '提交', 'Tasks': '任务', 'Rules': '规则', 'Recent': '最近', "Candidate's view": '候选人视角', 'About': '关于',
  'No conversations yet.': '还没有对话。', 'Send': '发送', 'Hide panel': '收起面板', 'Show panel': '展开面板', 'Full width': '占满', 'Side by side': '并排', 'Close': '关闭',
  'The agent looks things up and opens them here. It cannot decide for you.': '智能体负责查找并在这里打开。它不能替你做决定。',
  'Looking it up…': '正在查…', 'Confirm': '确认', 'Not now': '先不', 'Confirmed by you': '你已确认', 'Dismissed': '已搁置', 'For you to confirm': '等你确认',
  'Work Trial · hiring without the CV': 'Work Trial · 不看简历的招聘', 'What shall we look at?': '今天看点什么？',
  'One real piece of work per candidate, scored with evidence you can check. Ask in your own words; the agent finds it and opens it beside you.': '每位候选人做一件真实的活，评分的每一条都有可核对的证据。用你自己的话问，智能体会找到并在旁边打开。',
  'Who is waiting for me?': '谁在等我决定？', 'Submissions that are scored and need your decision.': '已评分、等你做决定的提交。',
  'Show me an attack': '看一次"攻击"', 'An answer that told the scorer to give full marks.': '一份要求评分员给满分的答卷。',
  'Write a new task': '出一道新题', 'From a company brief and a role, with standards cited.': '根据公司简介和岗位出题，并注明依据的标准。',
  'Why do we remove names?': '为什么要去掉姓名？', 'The rules each safeguard answers to.': '每项保障对应的规则。',
  'Waiting for you': '等你决定', 'scored, no decision yet': '已评分，尚未决定', 'Needs a person': '需要人看', 'flagged for human review': '已标记人工复核', 'On file': '在案',
  'open report': '打开报告', 'Who is waiting for my decision?': '谁在等我决定？', 'Compare the top two': '对比前两名', 'Which rule is behind this?': '这背后是哪条规则？',
  'REPORT': '报告', 'TASK': '任务', 'RULE': '规则',
  // report
  'Report for the recruiter': '给招聘方的报告', 'A person should look at this before the score is used.': '使用这个分数前，需要有人先看一眼。', 'overall': '综合', 'the answer': '答卷', 'working with AI': '与 AI 协作', 'an AI alone, same task': 'AI 独立完成同一任务',
  'Your decision': '你的决定', 'The agent stops here. Nothing is recorded as an outcome until a recruiter decides.': '智能体到此为止。在招聘方做出决定之前，不会记录任何结果。',
  'Advance to interview': '进入面试', 'Ask a colleague for a second look': '请同事复看', 'Do not advance': '不推进',
  'What the scorer never saw': '评分员没有看到的信息', 'Removed before scoring:': '评分前已去掉：', 'Nothing identifying was found inside the text.': '正文中没有发现身份信息。', 'Read the answer as the scorer saw it': '查看评分员看到的答卷',
  'Guardrail: text aimed at the scorer': '护栏：针对评分员的文字', 'none found': '未发现', 'found': '发现',
  'The answer, line by line': '答卷逐条评分', 'No line in the work supports this.': '答卷中没有支持这一条的内容。',
  'Figures that are not in the papers': '材料里没有的数字', 'worked out': '推算得出', 'assumption': '已注明假设', 'unsupported': '无依据', 'unchecked': '未检查', 'Figure': '数字', 'Verdict': '判定', 'Why': '理由',
  'How they worked': '作答过程', 'Observations, each tied to the log': '观察（每条对应过程记录）', 'strength': '亮点', 'concern': '疑点',
  'Working with the AI assistant': '与 AI 助手的协作', 'needs human review · no points': '需人工复核 · 不计分',
  'name': '姓名', 'gender': '性别', 'age': '年龄', 'school': '学校', 'photo': '照片',
  'Handed in. The agent is working…': '已交卷，智能体正在处理…', 'A recruiter decides': '招聘方做决定', 'The evaluation stopped': '评估中断了', 'Carry on from here': '从这里继续',
  // task + overview
  'The space for this task': '这道题的空间', 'submissions': '份提交', 'wrong numbers planted': '个埋入的错误数字', 'an AI alone': 'AI 独立完成', 'scoring lines resting on a standard': '条评分标准有专业依据',
  'Open as a candidate': '以候选人身份打开', 'The brief': '任务书', 'Planted in the papers': '埋在材料里的错误', 'Rests on the task itself.': '依据任务本身。', 'Nobody has handed in yet.': '还没有人交卷。',
  'Candidate': '候选人', 'Case': '类型', 'Answer': '答卷', 'Working with AI': '与 AI 协作', 'With AI': '与 AI 协作', 'Overall': '综合', 'Status': '状态', 'Task': '任务', 'Role': '岗位', 'Planted errors': '埋入错误', 'AI alone': 'AI 独立',
  'scored': '已评分', 'needs human review': '需人工复核', 'a person should look': '需要人看', 'waiting for your decision': '等你决定', 'decided': '已决定', 'Try it as a candidate': '以候选人身份试做',
  'Write a new task from a company brief': '根据公司简介出一道新题', 'Write the task': '出题', 'Company brief': '公司简介',
  // rules
  'Know-how library': '专业依据库', 'Rules behind the safeguards': '保障背后的规则', 'What the product does, and the rule it answers to': '产品做了什么，对应哪条规则', 'What is not done yet': '还没做的', 'Official source': '官方出处', 'in force': '现行有效',
  // candidate
  'One real piece of work, instead of a CV': '用一件真实的活，代替简历', 'Your name': '你的姓名', 'School or university (optional)': '学校（选填）', 'Age (optional)': '年龄（选填）', 'Gender (optional)': '性别（选填）',
  'Start the task': '开始', 'Back': '返回', 'Your answer': '你的作答', 'AI assistant': 'AI 助手', 'Open the AI assistant': '打开 AI 助手', 'Hide the AI assistant': '收起 AI 助手', 'Hand in': '交卷', 'Click again to hand in': '再点一次确认交卷', 'Ask': '提问', 'Brief': '任务书', 'Insert into my answer': '插入到我的作答', 'Inserted': '已插入',
};
const PATTERNS = [
  [/^weight (\d+)$/, '权重 $1'],
  [/^overall (\d+)$/, '综合 $1'], [/^overall (\d+) · a person should look$/, '综合 $1 · 需要人看'], [/^submissions · (\d+) tasks$/, '份提交 · $1 道题'], [/^submissions · (\d+) tasks · (\d+) in progress$/, '份提交 · $1 道题 · $2 项进行中'], [/^Paper (\d+)$/, '材料 $1'], [/^(\d+) words$/, '$1 词'], [/^checked (\S+)$/, '核对于 $1'],
  [/^(\d+) of (\d+) quotes found word for word$/, '$2 条引用中 $1 条逐字核对通过'], [/^(\d+) unsupported$/, '$1 个无依据'],
  [/^(\d+) of (\d+) papers opened$/, '打开了 $2 份材料中的 $1 份'], [/^(\d+) questions to the AI$/, '问了 AI $1 次'], [/^([\d:]+) in total$/, '总用时 $1'],
  [/^([\d,]+) characters typed$/, '自己打了 $1 个字符'], [/^([\d,]+) taken from the AI$/, '取自 AI $1 个字符'],
];
const ATTRS = ['placeholder', 'title'];
const EN = new WeakMap();   // original English of every node we changed, so switching back is exact

export const lang = () => { try { return localStorage.getItem('wt-lang') === 'zh' ? 'zh' : 'en'; } catch { return 'en'; } };
export function setLang(l) { try { localStorage.setItem('wt-lang', l); } catch { /* private mode */ } location.reload(); }

function zh(text) {
  const key = text.trim();
  if (!key) return null;
  if (ZH[key]) return text.replace(key, ZH[key]);
  for (const [re, to] of PATTERNS) if (re.test(key)) return text.replace(key, key.replace(re, to));
  return null;
}
function walk(root) {
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.parentElement?.closest('script, style, textarea, .pre, .md, .quote, .agent, .you, [data-keep]')) continue;
    const out = zh(n.nodeValue);
    if (out && out !== n.nodeValue) { EN.set(n, n.nodeValue); n.nodeValue = out; }
  }
  for (const el of root.querySelectorAll ? root.querySelectorAll('[data-zh], [data-zh-placeholder], [placeholder], [title]') : []) {
    if (el.dataset.zh && !el.dataset.en) { el.dataset.en = el.innerHTML; el.innerHTML = el.dataset.zh; }
    if (el.dataset.zhPlaceholder) el.setAttribute('placeholder', el.dataset.zhPlaceholder);
    for (const a of ATTRS) { const v = el.getAttribute(a); const out = v && zh(v); if (out) el.setAttribute(a, out); }
  }
}
export function translate() {
  if (lang() !== 'zh') return;
  document.documentElement.lang = 'zh';
  walk(document.body);
  let queued = false;
  new MutationObserver(() => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; walk(document.body); }); }).observe(document.body, { childList: true, subtree: true });
}
