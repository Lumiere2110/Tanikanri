import { expect, test } from "@playwright/test";

test("取り込んだ要件の小計・上限・履修条件を判定する", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("http://localhost:8800/");
  await page.getByLabel("パスワード", { exact: true }).fill("e2e-test-password");
  await page.getByLabel("パスワード（確認）").fill("e2e-test-password");
  await page.getByRole("button", { name: "設定して始める" }).click();

  const tile = (label: string) => page.locator(".tiles > div").filter({ hasText: label }).locator("dd");
  await expect(tile("未取得の必要単位")).toHaveText("16単位");

  await page.goto("http://localhost:8800/#/records");
  const entry = page.getByRole("form", { name: "履修した科目の入力" });
  const pick = (label: string, option: string) =>
    entry.locator("label").filter({ hasText: new RegExp("^" + label) }).locator("select").selectOption({ label: option });
  const submit = async (name: string) => {
    await entry.getByRole("button", { name: "登録" }).click();
    await expect(entry.getByRole("status")).toContainText(name);
  };
  for (const [typed, name] of [["他大学の講義", "他大学の講義"], ["英語ａ", "英語A"]]) {
    await entry.getByLabel("科目名").fill(typed);
    await pick("成績評価", "S・91〜100点");
    await submit(name);
  }
  // 59点以下は D で不合格になり、単位は増えない
  await entry.getByLabel("科目名").fill("基礎実験");
  await entry.getByLabel("点数").fill("59");
  await submit("基礎実験");
  const failed = page.locator(".list > li").filter({ hasText: "基礎実験" });
  await expect(failed).toContainText("不合格");
  await expect(failed).toContainText("評価：D（59点）");
  // 一覧にない科目
  await entry.getByLabel("科目名").fill("自由研究");
  await pick("科目分類", "専門");
  await pick("状態", "履修中");
  await entry.getByLabel("単位数").fill("2");
  await submit("自由研究");
  await expect(page.locator(".list > li")).toHaveCount(4);
  await page.screenshot({ path: "screenshots/mobile-entry.png", fullPage: true });

  await page.goto("http://localhost:8800/#/requirements");
  const card = page.locator(".card").filter({ hasText: "卒業研究の履修条件" });
  await expect(card).toContainText("合計：3 / 4 単位");
  await expect(card).toContainText("教養：3 / 3 単位");
  await expect(card).toContainText("指定の必修科目：1 / 2 科目");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  // 表の数字が横スクロールなしで見える
  expect(await page.locator(".table-wrap").evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: "screenshots/mobile-goals.png", fullPage: true });
});
