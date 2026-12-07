import { openStore } from './db.mjs';
const store = openStore();
console.log('SQLite 初始化完成', store.dir, '项目数', store.projects().length);
store.db.close();
