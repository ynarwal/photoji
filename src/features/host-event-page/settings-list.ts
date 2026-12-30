import { CHECK_CIRCLE_ICON, COMMENT_ICON, DELETE_ICON, EXTEND_ICON, LOCK_ICON, NOTE_ICON, PERSON_ICON, SLIDESHOW_ICON, UNLINK_ICON } from "../../icons";
import { formatEventDates } from "../../core/html";
import type { OwnedEvent } from "../../core/host-session";
import type { HostEventPageParts, WayUp } from "../../core/feature";
import type { Setting } from "../../core/setting";
import { canExtend, hasPaidFeatures } from "../../core/event";
import { EXTENSION_DAYS, PAID_KEPT_DAYS } from "../../core/kept-days";

const onOff = (isOn: boolean) => (isOn ? "On" : "Off");

function joinValue(event: OwnedEvent): string {
  if (event.invite_only) return "Invite-only";
  if (event.protected) return "Password";
  return "Link";
}

function likesAndCommentsValue(event: OwnedEvent): string {
  const hasLikes = event.likes_enabled === 1;
  const hasComments = event.comments_enabled === 1;
  if (hasLikes && hasComments) return "On";
  if (hasLikes) return "Likes only";
  return hasComments ? "Comments only" : "Off";
}

function welcomeSetting(event: OwnedEvent): Setting {
  const hasNote = event.welcome_note !== null && event.welcome_note !== "";
  return {
    sheet: "welcome-sheet",
    icon: NOTE_ICON,
    title: "Welcome note",
    hint: "Your message and cover photo at the top of the guest page.",
    value: hasNote ? "Added" : "None",
    isExtraOn: false,
    edit: hasNote ? { in: "part", covers: "#welcome", label: "Edit the welcome note" } : { in: "gap", title: "Add a welcome note", hint: "Guests read it before the photos." },
  };
}

const EXTEND: Setting = {
  sheet: "extend-sheet",
  icon: EXTEND_ICON,
  title: `Extend by ${EXTENSION_DAYS} days`,
  hint: "Keep the photos online for longer.",
  value: "Once",
  isExtraOn: false,
  edit: { in: "more", group: "event" },
};

function soldWith(wayUp: WayUp): string {
  return wayUp === "plan" ? "Monthly plan" : "Paid plan";
}

const KEEP_LONGER: Setting = {
  sheet: "upgrade-sheet",
  icon: EXTEND_ICON,
  title: "Keep photos longer",
  hint: `A paid event is kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it once.`,
  value: soldWith("event"),
  isExtraOn: false,
  id: "keep-longer",
  isPaidOnly: true,
  edit: { in: "more", group: "event" },
};

const KEEP_LONGER_ON_PLAN: Setting = {
  ...KEEP_LONGER,
  value: soldWith("plan"),
  hint: `With the monthly plan it’s kept for ${PAID_KEPT_DAYS} days after its last day, and you can extend it as often as you like.`,
};

const PAID_CONTROLS: Setting = {
  sheet: "upgrade-sheet",
  icon: LOCK_ICON,
  title: "Approval, password, invite-only and reveal",
  hint: "Choose who gets in and what they see.",
  value: soldWith("event"),
  isExtraOn: false,
  id: "paid-host-controls",
  isPaidOnly: true,
  edit: { in: "more", group: "join" },
};

function lockedControls(wayUp: WayUp | null): Setting | null {
  return wayUp === null ? null : { ...PAID_CONTROLS, value: soldWith(wayUp) };
}

export function canUpgradeToKeep(event: OwnedEvent, wayUp: WayUp | null): boolean {
  if (wayUp === "plan") return true;
  return wayUp !== null && event.plan !== "studio" && event.extended === 0;
}

function keptSetting(event: OwnedEvent, wayUp: WayUp | null): Setting | null {
  if (canExtend(event)) return event.plan === "studio" ? { ...EXTEND, value: "" } : EXTEND;
  if (!canUpgradeToKeep(event, wayUp)) return null;
  return wayUp === "plan" ? KEEP_LONGER_ON_PLAN : KEEP_LONGER;
}

function detailsSetting(event: OwnedEvent): Setting {
  return {
    sheet: "details-sheet",
    icon: EXTEND_ICON,
    title: "Name and date",
    hint: "Shown at the top of the guest page.",
    value: formatEventDates(event),
    isExtraOn: false,
    edit: { in: "part", covers: "#top", outlines: "h1, #dateline, .photo-count", label: "Edit name and date" },
  };
}

function joinSetting(event: OwnedEvent): Setting {
  return {
    sheet: "join-sheet",
    icon: LOCK_ICON,
    title: "Who can join",
    hint: "Let in anyone with the link, or ask for a password or an invite.",
    value: joinValue(event),
    isExtraOn: hasLimitedEntry(event),
    edit: { in: "more", group: "join" },
  };
}

function approvalSetting(event: OwnedEvent): Setting {
  const isOn = event.approval_required === 1;
  const words = { title: "Approve photos first", hint: "Hide new photos from other guests until you approve them." };
  return {
    ...words,
    sheet: "approval-sheet",
    icon: CHECK_CIRCLE_ICON,
    value: onOff(isOn),
    isExtraOn: isOn,
    edit: { in: "more", group: "guests", switches: [{ ...words, path: "approval", field: "approval", isOn }] },
  };
}

function reactionsSetting(event: OwnedEvent): Setting {
  return {
    sheet: "reactions-sheet",
    icon: COMMENT_ICON,
    title: "Likes and comments",
    hint: "Let guests like photos and comment on them.",
    value: likesAndCommentsValue(event),
    isExtraOn: false,
    edit: {
      in: "more",
      group: "guests",
      switches: [
        { path: "likes", field: "likes", title: "Likes", hint: "Let guests like photos.", isOn: event.likes_enabled === 1 },
        { path: "comments", field: "comments", title: "Comments", hint: "Let guests comment on photos.", isOn: event.comments_enabled === 1 },
      ],
    },
  };
}

function justMeSetting(event: OwnedEvent): Setting {
  const isOn = event.just_me !== 1;
  const words = { title: "Let guests add photos", hint: "Guests upload from their camera roll. Off, only you add photos." };
  return { ...words, sheet: "just-me-sheet", icon: PERSON_ICON, value: onOff(isOn), isExtraOn: isOn, edit: { in: "more", group: "join", switches: [{ ...words, path: "just-me", field: "guests_add", isOn }] } };
}

function slideshowSetting(event: OwnedEvent, wayUp: WayUp | null): Setting | null {
  const shared = { icon: SLIDESHOW_ICON, title: "Slideshow", hint: "Show the photos on a screen at the event.", isExtraOn: false, edit: { in: "host-page" } } as const;
  if (hasPaidFeatures(event.plan)) return { ...shared, sheet: "slideshow-sheet", value: "", id: "slideshow-open" };
  if (wayUp === null) return null;
  return { ...shared, sheet: "upgrade-sheet", value: soldWith(wayUp), id: "paid-features", isPaidOnly: true };
}

export const STATS_WORDS = { title: "Stats", hint: "Photos and guests, hour by hour." };

const DANGER: Setting[] = [
  {
    sheet: "revoke-sheet",
    icon: UNLINK_ICON,
    title: "Revoke link",
    hint: "Stop the current link and QR code working, and get new ones.",
    value: "",
    isExtraOn: false,
    isDestructive: true,
    edit: { in: "more", group: "event" },
  },
  { sheet: "delete-event-sheet", icon: DELETE_ICON, title: "Delete event", hint: "Delete every photo for good.", value: "", isExtraOn: false, isDestructive: true, edit: { in: "more", group: "event" } },
];

export type EventSettings = { look: Setting[]; settings: Setting[]; danger: Setting[] };

function hasLimitedEntry(event: OwnedEvent): boolean {
  return event.protected === 1 || event.invite_only === 1;
}

export function canSetWhoJoins(event: OwnedEvent): boolean {
  return hasPaidFeatures(event.plan) || hasLimitedEntry(event);
}

export function canSetApproval(event: OwnedEvent): boolean {
  const isOffered = hasPaidFeatures(event.plan) || event.approval_required === 1;
  return isOffered && event.just_me !== 1;
}

export function eventSettings(event: OwnedEvent, parts: HostEventPageParts[], wayUp: WayUp | null): EventSettings {
  const settings = [
    keptSetting(event, wayUp),
    canSetWhoJoins(event) ? joinSetting(event) : null,
    ...parts.map((part) => part.settingAfterJoin?.(event)),
    canSetApproval(event) ? approvalSetting(event) : null,
    hasPaidFeatures(event.plan) ? null : lockedControls(wayUp),
    ...parts.map((part) => part.settingBeforeJustMe?.(event)),
    reactionsSetting(event),
    justMeSetting(event),
    slideshowSetting(event, wayUp),
  ];
  return { look: [detailsSetting(event), welcomeSetting(event)], settings: settings.filter((setting) => setting != null), danger: DANGER };
}
