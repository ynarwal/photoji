import {
  closeTheSheetThenSave,
  downloadWhenTheRequestFails,
  downloadWhenTheServerFails,
  downloadWhenThePhotoIsCutOff,
  SAVING_TIMEOUT_MS,
  shareOnTheSecondTap,
} from "./photo-saving";
import { devices, test } from "./test";
import { HTTP_SERVER } from "./worker";

test.use({ ...devices["Pixel 7"] });
test.setTimeout(SAVING_TIMEOUT_MS);

test("when the request for a photo fails on an Android phone, Share says so and Download still saves it", async ({ page }) => {
  await downloadWhenTheRequestFails(page, HTTP_SERVER);
});

test("when the server answers with an error on an Android phone, Share says so and Download still saves it", async ({ page }) => {
  await downloadWhenTheServerFails(page, HTTP_SERVER);
});

test("half a photo is never shared from an Android phone, and Download saves it whole", async ({ page }) => {
  await downloadWhenThePhotoIsCutOff(page, HTTP_SERVER);
});

test("when an Android phone refuses the share sheet after a slow photo, the next tap shares it at once", async ({ page }) => {
  await shareOnTheSecondTap(page, HTTP_SERVER);
});

test("closing the share sheet on an Android phone saves nothing, and the next tap works", async ({ page }) => {
  await closeTheSheetThenSave(page, HTTP_SERVER);
});
