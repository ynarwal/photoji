import type { Page } from "./test";

// The New event form keeps this switch in its closed "More options" group.
export async function letGuestsAdd(page: Page, wanted = true) {
  await page.locator("details.more-options > summary").click();
  await page.getByLabel("Let guests add photos").setChecked(wanted);
}
