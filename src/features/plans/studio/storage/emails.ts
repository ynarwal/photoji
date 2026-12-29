import { emailBody, sendEmail, type EmailContent, type EmailKind } from "../../../../core/email";
import { SHARE_ORIGIN } from "../../../../core/html";
import { STUDIO_FULL, STUDIO_GB } from "../../../../core/studio-room";
import { MAKE_ROOM } from "./bar";
import { changeToldLevel, type StudioUsage } from "./queries";
import { gigabytes, storageNews, type StorageLevel } from "./usage";

type StorageEmail = { kind: EmailKind; subject: string; content: EmailContent };

const HOW_TO_MAKE_ROOM = `${MAKE_ROOM} Deleting an event deletes its photos for good, so download them first.`;
const OPEN_EVENTS = { label: "Open your events", url: `${SHARE_ORIGIN}/host` };

function nearlyFullEmail(usedBytes: number): StorageEmail {
  return {
    kind: "studio-storage-near",
    subject: `Your Studio plan’s ${STUDIO_GB} GB is nearly full`,
    content: {
      preheader: "Once it’s full, new uploads wait until there is room",
      paragraphs: [
        `Your events hold ${gigabytes(usedBytes)} GB of original photos, and your Studio plan has room for ${STUDIO_GB} GB.`,
        "Once it’s full, new uploads wait until there is room. The photos you already have are safe.",
        HOW_TO_MAKE_ROOM,
      ],
      button: OPEN_EVENTS,
    },
  };
}

function fullEmail(): StorageEmail {
  return {
    kind: "studio-storage-full",
    subject: `${STUDIO_FULL}, so new uploads wait`,
    content: {
      preheader: "Nothing is deleted. Make room and uploads carry on",
      paragraphs: [
        `${STUDIO_FULL}, so nobody can add photos to your events for now. Nothing is deleted to make room.`,
        HOW_TO_MAKE_ROOM,
        "Once there is room, photos waiting on a page that is still open carry on by themselves.",
      ],
      button: OPEN_EVENTS,
    },
  };
}

async function sendStorageEmail(env: Env, { email, usedBytes }: StudioUsage, level: StorageLevel): Promise<boolean> {
  const { kind, subject, content } = level === "full" ? fullEmail() : nearlyFullEmail(usedBytes);
  return sendEmail(env, kind, { to: email, subject, ...emailBody(content) });
}

export async function tellAboutStorage(env: Env, usage: StudioUsage): Promise<void> {
  const news = storageNews(usage.told, usage.usedBytes);
  if (!news || !(await changeToldLevel(env, usage.id, usage.told, news.told)) || !news.sends) return;
  const isSent = await sendStorageEmail(env, usage, news.told).catch(() => false);
  if (!isSent) await changeToldLevel(env, usage.id, news.told, usage.told);
}
