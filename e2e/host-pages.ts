import { expect, type Page } from "./test";

export type HostPageName = "Share" | "Look" | "More options" | "Stats";

async function follow(page: Page, row: ReturnType<Page["locator"]>, name: HostPageName) {
  const href = await row.getByRole("link", { name, exact: name !== "Stats" }).getAttribute("href");
  if (href === null) throw new Error(`The ${name} link has no address`);
  await page.goto(href);
}

// Stats has no tab of its own: More options links to it, and stays the chosen tab there.
export async function goToHostPage(page: Page, name: HostPageName) {
  const nav = page.getByRole("navigation", { name: "Event pages" });
  const tab = name === "Stats" ? "More options" : name;
  await follow(page, nav, tab);
  if (name === "Stats") await follow(page, page.locator("#settings-card"), name);
  await expect(nav.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", name === "Stats" ? "true" : "page");
}
