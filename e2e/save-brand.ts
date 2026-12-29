import type { Page } from "./test";

export type Wanted = { name: string; colour?: string; website?: string; hasLogo?: boolean };

export async function seeThroughLogo(page: Page): Promise<Buffer> {
  const encoded = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1600;
    canvas.height = 1600;
    const pen = canvas.getContext("2d")!;
    pen.fillStyle = "#143d2b";
    pen.beginPath();
    pen.arc(420, 800, 110, 0, 2 * Math.PI);
    pen.fill();
    pen.fillRect(580, 700, 640, 70);
    pen.fillRect(580, 830, 420, 70);
    return canvas.toDataURL("image/png").split(",")[1]!;
  });
  return Buffer.from(encoded, "base64");
}

export async function saveBrand(host: Page, { name, colour, website, hasLogo = false }: Wanted): Promise<void> {
  await host.goto("/host/brand");
  await host.getByLabel("Business name").fill(name);
  if (hasLogo) await host.getByLabel("Logo (optional)").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: await seeThroughLogo(host) });
  if (hasLogo) await host.locator("#logo-now").waitFor();
  if (colour) await host.getByLabel("Colour (optional)").fill(colour);
  if (website) await host.getByLabel("Website (optional)").fill(website);
  await host.getByRole("button", { name: "Save" }).click();
  await host.locator("#brand-notice").waitFor();
}
