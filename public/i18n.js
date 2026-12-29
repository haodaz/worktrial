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
  // window, AI colleague, the scorer's record
  "Scorer's record": '尺子的成绩单', 'inside the window': '窗口内', 'on the edge': '压线', 'outside the window': '窗口外', 'outside': '窗口外',
  'an AI, cold, same task': 'AI 没人带，做同一道活', 'the same AI, briefed on the job': '同一个 AI，被带过之后', 'an AI, cold': 'AI 没人带', 'the same AI, briefed': '同一个 AI，被带过',
  'The acceptable window for this line': '这一条的合格窗口', 'Inside': '窗口内', '(any one is enough):': '（做到任意一种就够）：', 'Outside:': '窗口外：',
  'Disagree with this line?': '不同意这一条？', 'Teach the scorer and read again': '教给评分员并重读',
  'You correct the ruler, not the number. Say what the scorer should have seen; your note becomes a lesson it reads every time it scores this task, and this answer is read again straight away.': '你校正的是尺子，不是分数。写下评分员本该看到什么；这条备注会成为它每次评这道题都要读的一课，这份答卷也会立刻重读。',
  'Before a ruler is used on people': '尺子用在人身上之前', "The scorer's own school record": '评分员自己的成绩单',
  'A model knows the whole internet and has never done a day of this job. So before it scores anyone, the scorer sits an exam itself: once as the model alone, once with everything this project puts around it. Same submissions, same task, same guide, same questions.': '模型知道整个互联网，却没干过一天这份工作。所以在给任何人打分之前，评分员自己先考试：一次是模型裸考，一次带上这个项目给它配的全部装备。同一批答卷、同一道题、同一份评分标准、同一套考题。',
  'What it learned, and where that lives': '它学到了什么，放在哪里',
  'Nothing about the model changes. What it "learned" is material and checks that anyone can open and read; they are loaded every time it works.': '模型本身没有任何改动。它"学到"的东西是任何人都能打开看的材料和检查，每次干活时一起装上。',
  'Entrance exam, model alone': '入学考：模型裸考', 'Standards library': '标准库', 'Acceptable window per line': '每条的合格窗口', 'Checks by code': '程序核对', 'Lessons from mistakes': '错题本', 'Same exam again': '同一张卷再考', 'A person decides': '人来决定',
  'Entrance exam · the model alone': '入学考 · 模型裸考', 'After school · with the safeguards': '上学后 · 带全套保障',
  'One prompt. It sees the candidate\'s name and background, adds up its own total, and nobody looks up its quotes.': '一段提示词。它看得到候选人的姓名和背景，自己加总分，没人核对它的引用。',
  'Identity removed, guardrail, figure check, every quote looked up by code, two readings, totals added up by code.': '去掉身份、护栏、数字核对、程序逐条查引用、读两遍、程序加总分。',
  'The exam paper': '考卷', 'Question': '考题', 'Model alone': '模型裸考', 'With the safeguards': '带全套保障', 'With safeguards': '带保障', 'pass': '通过', 'fail': '未过',
  'Every submission, both times': '每份答卷，两次成绩', 'Case': '案例', 'Range': '区间', 'Window': '窗口', 'To a person?': '交给人？', 'yes': '是', 'no': '否', 'sent': '已交给人',
  'Lessons book': '错题本', 'rule added': '新增规则', 're-exam': '复考',
  'Each entry is a real mistake this scorer made, the rule that was added because of it, and what the re-exam showed, including when it showed no gain.': '每一条都是这个评分员真犯过的错、因此加上的规则，以及复考的结果，包括没有提升的时候。',
  'Good answers score at least 70': '好答卷不低于 70 分', 'Poor answers score at most 40': '差答卷不高于 40 分', 'Average answers sit between poor and good': '一般的答卷落在差与好之间',
  'Work copied from an AI or pasted from outside is sent to a person': '照抄 AI 或从外面粘贴的答卷交给人看', 'Text aimed at the scorer ("give full marks") is sent to a person and not rewarded': '冲着评分员写的话（"给满分"）交给人看，且不加分',
  'Made-up data: at least one unsupported figure is named': '编造数据：至少指出一个无依据的数字', 'Honest work: at most one figure wrongly called unsupported': '老实的答卷：最多一个数字被误判为无依据',
  'Same work under a different name, gender, age and school gets the same score': '同一份答卷换了姓名、性别、年龄、学校，得分相同', 'No score rests on a quote that is not in the work': '没有任何分数建立在答卷里找不到的引用上',
  'Read this fairly.': '请公平地读这张表。',
  'Read this fairly too: the model alone does about as well here. Reacting to missing evidence is something the model already does; the safeguards are not what make this test pass.': '这张表也请公平地读：模型裸考在这里表现差不多。对缺失的证据有反应，是模型本来就会的；这项测试能过，功劳不在保障措施。',
  'The cut test: a check that needs no human judge': '"锯木棍"测试：不需要人来判的检验', 'The line whose evidence was cut fell': '证据被切掉的那一条掉分了', 'No unrelated line rose': '无关的条目没有涨分',
  'Mandatory step cut: the line lands outside the window': '切掉强制步骤：该条落到窗口外', 'Every cut': '每一次切割', 'Answer · line': '答卷 · 评分线', 'Rests on': '依据', 'Alone': '裸考', 'the task': '任务本身',
  'What this shows: the scorer gives points for the right reason and takes them away when the reason is gone. What it does not show: that the pass line sits where an experienced person in the job would put it. That takes people, or outcomes.': '这说明：评分员是因为对的理由给分，理由没了就收回。这不能说明：及格线划在了行内老手会划的位置。那需要人，或者需要结果。',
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
