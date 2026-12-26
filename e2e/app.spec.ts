import { expect, test } from "@playwright/test";

const PASSWORD = "e2e-test-password";

test("設定から卒業要件の判定まで一通り使える", async ({ page, browser }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("dialog", (d) => d.accept());
  const nav = (name: string) => page.getByRole("navigation").getByRole("link", { name }).click();
  // 選択欄を囲む label の文字には選択肢も含まれるため、先頭の文字で探す
  const choose = (label: string, option: string) =>
    page.getByRole("dialog").locator("label").filter({ hasText: new RegExp("^" + label) })
      .locator("select").selectOption({ label: option });
  const save = async () => {
    await page.getByRole("button", { name: "保存" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };

  await page.goto("/");
  await page.getByLabel("パスワード", { exact: true }).fill(PASSWORD);
  await page.getByLabel("パスワード（確認）").fill(PASSWORD);
  await page.getByRole("button", { name: "設定して始める" }).click();
  await expect(page.getByRole("heading", { name: "ホーム" })).toBeVisible();

  // ④ 必要単位数
  await nav("卒業要件");
  await page.getByRole("button", { name: "教養科目を編集" }).click();
  await page.getByLabel("必要単位数").fill("8");
  await save();

  // ② 科目の追加と検索
  await nav("科目一覧");
  for (const [name, kind] of [["線形代数", "必修"], ["解析学", "必修"], ["哲学", "選択"]]) {
    await page.getByRole("button", { name: "科目を追加" }).click();
    await page.getByLabel("科目名").fill(name);
    await choose("区分", kind);
    await save();
  }
  await page.getByLabel("区分で絞り込み").selectOption({ label: "必修" });
  await expect(page.locator(".list > li")).toHaveCount(2);
  await page.getByLabel("検索", { exact: true }).fill("線形");
  await expect(page.locator(".list > li")).toHaveCount(1);
  await page.screenshot({ path: "screenshots/courses.png", fullPage: true });

  // ③ 成績の登録
  await nav("単位登録");
  const entry = page.getByRole("form", { name: "履修した科目の入力" });
  const pick = (label: string, option: string) =>
    entry.locator("label").filter({ hasText: new RegExp("^" + label) }).locator("select").selectOption({ label: option });
  await entry.getByLabel("科目名").fill("線形代数");
  await entry.getByLabel("点数").fill("65");
  await expect(entry.locator("select").nth(1).locator("option:checked")).toHaveText("C・60〜70点");
  await entry.getByLabel("取得年度").fill("2026");
  await entry.getByLabel("取得学期").fill("前期");
  await entry.getByRole("button", { name: "登録" }).click();
  await expect(entry.getByRole("status")).toContainText("線形代数");
  await entry.getByLabel("科目名").fill("哲学");
  await pick("状態", "履修中");
  await entry.getByRole("button", { name: "登録" }).click();
  await expect(page.locator(".list > li")).toHaveCount(2);

  // 登録後の編集
  await page.getByRole("button", { name: "線形代数の履修状況を編集" }).click();
  await choose("成績評価", "A・81〜90点");
  await page.screenshot({ path: "screenshots/record-dialog.png" });
  await save();
  await page.screenshot({ path: "screenshots/records.png", fullPage: true });

  // ① 集計
  const checkHome = async (target: typeof page) => {
    const tile = (label: string) => target.locator(".tiles > div").filter({ hasText: label }).locator("dd");
    await expect(target.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "25");
    await expect(tile("卒業必要単位数")).toHaveText("8単位");
    await expect(tile("取得済み")).toHaveText("2単位");
    await expect(tile("履修中")).toHaveText("2単位");
    await expect(tile("未取得の必要単位")).toHaveText("6単位");
    await expect(tile("現在のGPA")).toHaveText("3.00");
    await expect(tile("必修の未取得")).toHaveText("1科目");
    await expect(target.locator(".attention")).toContainText("解析学");
  };
  await nav("ホーム");
  await checkHome(page);
  await page.screenshot({ path: "screenshots/home.png", fullPage: true });
  await page.reload();
  await checkHome(page);

  // スマホの大きさ・ダークモードの別端末から、同じデータが見える
  const phone = await browser.newContext({
    baseURL: "http://localhost:8799", viewport: { width: 375, height: 812 }, colorScheme: "dark",
  });
  const mobile = await phone.newPage();
  await mobile.goto("/");
  await mobile.getByLabel("パスワード").fill(PASSWORD);
  await mobile.getByRole("button", { name: "ログイン" }).click();
  await checkHome(mobile);
  for (const path of ["courses", "records", "requirements", "home"]) {
    await mobile.goto("/#/" + path);
    await expect(mobile.locator("nav a[aria-current]")).toHaveAttribute("href", "#/" + path);
    const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, path).toBeLessThanOrEqual(0);
    await mobile.screenshot({ path: `screenshots/mobile-${path}.png`, fullPage: true });
  }
  await phone.close();

  // 削除とログアウト
  await nav("科目一覧");
  await page.getByRole("button", { name: "哲学を編集" }).click();
  await page.getByRole("button", { name: "削除", exact: true }).click();
  await expect(page.locator(".list > li")).toHaveCount(2);
  await page.getByRole("button", { name: "ログアウト" }).click();
  await expect(page.getByRole("button", { name: "ログイン" })).toBeVisible();
  expect(errors).toEqual([]);
});
