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
  for (const name of ["他大学の講義", "英語A"]) {
    await page.getByRole("button", { name: `${name}の履修状況を登録` }).click();
    const select = (label: string) => page.getByRole("dialog").locator("label").filter({ hasText: new RegExp("^" + label) }).locator("select");
    await select("状態").selectOption({ label: "取得済み" });
    await select("成績評価").selectOption({ label: "秀" });
    await page.getByLabel("取得年度").fill("2026");
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }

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
