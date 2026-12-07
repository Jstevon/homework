import { GlobeScene, featureLocations } from './globe-scene.js';
import { sections } from './cover-study-catalog.js';
import { books, band, percent, coverCSV } from './cover-study-data.js';

const byId = new Map(books.map(book => [book.id, book]));
const $ = id => document.getElementById(id);
const questions = {
  red: {
    label: '红色占了多少？', values: ['至少一半', '一成至不足一半', '不足一成'],
    value: band, note: 'colorNote', metric: b => percent(b), unit: '红色像素占封面面积',
    defaults: ['b9', 'b6'], layer: 'form',
    headline: counts => books.length + ' 本中，只有 ' + counts[0] + ' 本封面的红色达到一半',
    explanation: '同样用红，《长征亲历记》把红色铺作底色，《红军长征记》只在竖排书名上点红。比较面积时，还要看红色落在哪里。'
  },
  title: {
    label: '书名怎么排？', values: ['横排', '竖排'], value: b => b.direction,
    note: 'typeNote', metric: b => b.direction, unit: '主书名阅读方向 · AI 初标',
    defaults: ['b5', 'b9'], layer: 'form',
    headline: counts => '主书名横排 ' + counts[0] + ' 本、竖排 ' + counts[1] + ' 本',
    explanation: '《长征：1934—1936》把年份夹在上下两个红字之间；《长征亲历记》把金黄色书名分成两行。同样突出“长征”，阅读顺序不同。'
  },
  people: {
    label: '人物怎样出现？', values: ['行进队列', '群像与剪影', '边角小图标', '未辨见人物'],
    value: b => b.people, note: 'peopleNote', metric: b => b.people, unit: '人物呈现方式 · AI 初标',
    defaults: ['b1', 'b2'], layer: 'narrative',
    headline: counts => '有 ' + counts[0] + ' 本用行进队列表现集体行动，封面用色却相差很大',
    explanation: '《精神与理想》的队伍沿红色山坡向上延伸，《读懂长征》把队伍缩小在雪地中。可以循着“行进队列”这条共同特征比较两种场景。'
  }
};
const hues = ['#f6c277', '#a6d4ef', '#98dfb3', '#dbbff7'];
const state = { question: 'red', group: null, pair: [] };
const scene = new GlobeScene($('globe'), (kind, id) => kind === 'book' ? chooseBook(id) : chooseGroup(id));
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
function groupsFor(q) {
  return q.values.map((value, i) => ({
    id: value, value, layer: q.layer, color: hues[i],
    members: books.filter(b => q.value(b) === value).map(b => b.id)
  }));
}
function setQuestion(key) {
  state.question = key;
  state.group = null;
  state.pair = [...questions[key].defaults];
  scene.reset();
  render();
}
function chooseGroup(id) {
  const q = questions[state.question];
  if (state.group === id) return setQuestion(state.question);
  const members = books.filter(b => q.value(b) === id).map(b => b.id);
  if (!members.length) return;
  state.group = id;
  state.pair = [members[0], members[1] || q.defaults.find(key => key !== members[0])];
  render();
}
function chooseBook(id, slot = 0) {
  if (state.pair[1-slot] === id) state.pair[1-slot] = state.pair[slot];
  state.pair[slot] = id;
  state.group = questions[state.question].value(byId.get(id));
  render();
}
function card(b, slot, q) {
  const word = slot === 0 ? '左' : '右';
  const options = books.map(book => '<option value="' + book.id + '"' + (book.id === b.id ? ' selected' : '') + '>' + escape(book.title) + '</option>').join('');
  const samples = b.palette.map(s => '<i style="background:' + s.hex + '" title="' + s.hex + ' · ' + (100*s.share).toFixed(1) + '%"></i>').join('');
  return '<article class="case"><select aria-label="选择' + word + '侧对读书籍" data-slot="' + slot + '">' + options + '</select>' +
    '<div class="plate"><img src="' + b.src + '" width="' + b.width + '" height="' + b.height + '" alt="' + escape(b.title) + '，书展封面"></div>' +
    '<p class="caption">' + escape(b.press) + ' · ' + b.year + '<br>' + escape(b.author) + '</p>' +
    '<div class="metric">' + escape(q.metric(b)) + '</div><p class="caption">' + q.unit + '</p>' +
    '<p class="note">' + escape(b[q.note]) + '</p><div class="swatches" aria-label="三个最高频色样">' + samples + '</div>' +
    '<a target="_blank" rel="noopener" href="' + b.url + '">查看书展原图 ↗</a></article>';
}
function crossTable(q, groups) {
  function row(label, subset) {
    return '<tr><th scope="row">' + label + '</th>' + groups.map(g => '<td>' + subset.filter(b => q.value(b) === g.id).length + '</td>').join('') + '<td>' + subset.length + '</td></tr>';
  }
  return '<table aria-label="书展主题和当前特征的交叉计数"><thead><tr><th scope="col">书展主题</th>' +
    groups.map(g => '<th scope="col">' + g.value + '</th>').join('') + '<th scope="col">合计</th></tr></thead><tbody>' +
    sections.map((section, i) => row(section, books.filter(b => b.section === i))).join('') +
    '</tbody><tfoot>' + row('全部样本', books) + '</tfoot></table>';
}
function render() {
  const q = questions[state.question], groups = groupsFor(q);
  document.querySelectorAll('[data-question]').forEach(el => el.setAttribute('aria-pressed', el.dataset.question === state.question));
  $('headline').textContent = q.headline(groups.map(g => g.members.length));
  $('explanation').textContent = q.explanation;
  const group = groups.find(g => g.id === state.group);
  scene.set({ features: groups, locations: featureLocations(groups), books: books.map(b => ({id: b.id, title: b.short || b.title})),
    active: state.group, selection: [], highlightedBooks: group?.members || [], comparisonBooks: state.pair, featureLabelsFirst: true });
  $('groups').innerHTML = groups.map(g => '<button data-group="' + escape(g.id) + '" aria-pressed="' + (g.id === state.group) + '"><span class="mark" style="color:' + g.color + '">●</span>' + g.value + ' · ' + g.members.length + ' 本</button>').join('');
  $('members').innerHTML = group ? '本组书目　' + group.members.map(id => '<button data-book="' + id + '">' + escape(byId.get(id).short || byId.get(id).title) + '</button>').join(' / ') : '亮线连接右侧两本书与各自的特征。点选特征可查看同组书目。';
  $('pair').innerHTML = state.pair.map((id, i) => card(byId.get(id), i, q)).join('');
  $('cross').innerHTML = crossTable(q, groups);
}
function exportData() {
  const url = URL.createObjectURL(new Blob([coverCSV()], {type:'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = '长征图书封面比较-8本.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$('questions').innerHTML = Object.entries(questions).map(([key,q]) => '<button data-question="' + key + '">' + q.label + '</button>').join('');
$('questions').onclick = e => { const el = e.target.closest('[data-question]'); if (el) setQuestion(el.dataset.question); };
$('groups').onclick = e => { const el = e.target.closest('[data-group]'); if (el) { chooseGroup(el.dataset.group); Array.from($('groups').children).find(b => b.dataset.group === el.dataset.group)?.focus(); } };
$('members').onclick = e => { const el = e.target.closest('[data-book]'); if (el) chooseBook(el.dataset.book); };
$('pair').onchange = e => {
  const slot = Number(e.target.dataset.slot);
  chooseBook(e.target.value, slot);
  $('pair').querySelector('[data-slot="' + slot + '"]').focus();
};
$('out').onclick = () => scene.scale(1/1.15);
$('in').onclick = () => scene.scale(1.15);
$('reset').onclick = () => scene.reset();
$('csv').onclick = exportData;
$('status').hidden = true;
$('results').hidden = false;
setQuestion('red');
