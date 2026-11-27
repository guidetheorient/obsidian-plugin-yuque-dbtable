// L1 数据层测试：纯函数，不依赖浏览器
import test from "node:test";
import assert from "node:assert/strict";
import {
  createDatabase,
  makeField,
  makeOption,
  newRow,
  matchFilter,
  filterNeedsValue,
  opsForType,
  defaultView,
} from "../src/data.ts";

const db0 = () => createDatabase("t", false);

test("空值筛选条件不生效（不能把数据全过滤掉）", () => {
  const db = db0();
  const f = makeField("date", "日期");
  db.fields.push(f);
  const row = newRow(db.fields, { [f.id]: "2024-10-01" });
  db.records.push(row);
  const cond = { id: "c1", fieldId: f.id, op: "is", value: "" };
  assert.equal(matchFilter(db, defaultView(), f, row, cond), true);
  const cond2 = { id: "c2", fieldId: f.id, op: "is", value: "2024-10-01" };
  assert.equal(matchFilter(db, defaultView(), f, row, cond2), true);
  const cond3 = { id: "c3", fieldId: f.id, op: "is", value: "2025-01-01" };
  assert.equal(matchFilter(db, defaultView(), f, row, cond3), false);
});

test("isEmpty / isNotEmpty 不需要值", () => {
  const db = db0();
  const f = makeField("text", "书名");
  db.fields.push(f);
  const row = newRow(db.fields, { [f.id]: "" });
  db.records.push(row);
  assert.equal(filterNeedsValue("isEmpty"), false);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "isEmpty", value: "" }), true);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "isNotEmpty", value: "" }), false);
});

test("多选 has / hasNot", () => {
  const db = db0();
  const opt = makeOption("fiction", "green");
  const f = makeField("multiselect", "类型", { options: [opt] });
  db.fields.push(f);
  const row = newRow(db.fields, { [f.id]: [opt.id] });
  db.records.push(row);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "has", value: opt.id }), true);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "hasNot", value: opt.id }), false);
});

test("单选 is / isNot", () => {
  const db = db0();
  const opt = makeOption("已读完", "yellow");
  const f = makeField("status", "状态", { options: [opt] });
  db.fields.push(f);
  const row = newRow(db.fields, { [f.id]: opt.id });
  db.records.push(row);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "is", value: opt.id }), true);
  assert.equal(matchFilter(db, defaultView(), f, row, { id: "c", fieldId: f.id, op: "isNot", value: opt.id }), false);
});

test("每种字段类型都有对应运算符", () => {
  for (const t of ["text", "number", "select", "multiselect", "status", "date"]) {
    const ops = opsForType(t);
    assert.ok(ops.length > 0, `${t} 缺少运算符`);
  }
});
