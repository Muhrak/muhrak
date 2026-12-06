import type { ComponentType, ReactNode, SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Muhrak's status icons (developer request, 6 Dec 2026), drawn from the
 * "Essential · Outline (Stroke)" icon pack in refs/muhrak ai/icon packs.jpeg:
 * a 24 grid, a 1.5 stroke with round ends and joins, circles of radius 8.75,
 * soft rounded corners. Icons the pack has (clock, info, warning, shield,
 * file, archive, eye, pencil, minus circle, broadcast) follow its drawing;
 * the ones it does not have (check, thumbs up, box, truck, wallet ...) are
 * drawn on the same grid and shapes so the set reads as one.
 *
 * Used for every status icon, status badge, inline alert and toast. Each
 * icon takes the usual SVG props (className for size and colour, strokeWidth).
 */

export type IconProps = Omit<SVGProps<SVGSVGElement>, "ref">;
export type IconComponent = ComponentType<IconProps>;

function icon(name: string, body: ReactNode): IconComponent {
  function Icon({ className, strokeWidth = 1.5, ...props }: IconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
        className={cn("size-6 shrink-0", className)}
        {...props}
      >
        {body}
      </svg>
    );
  }
  Icon.displayName = `${name}Icon`;
  return Icon;
}

/** A dot (as in "i" and "!"): filled, a little heavier than the stroke, like the pack. */
const dot = (cx: number, cy: number) => <circle cx={cx} cy={cy} r={1} fill="currentColor" stroke="none" />;
const ring = <circle cx={12} cy={12} r={8.75} />;
const shield = <path d="M10.58 3.99L6.64 5.35Q4.75 6 4.75 8L4.75 10.75Q4.75 13.75 6.91 15.83L10.56 19.36Q12 20.75 13.44 19.36L17.09 15.83Q19.25 13.75 19.25 10.75L19.25 8Q19.25 6 17.36 5.35L13.42 3.99Q12 3.5 10.58 3.99Z" />;
const box = <path d="M13.53 3.84L18.22 6.41Q19.75 7.25 19.75 9L19.75 15Q19.75 16.75 18.22 17.59L13.53 20.16Q12 21 10.47 20.16L5.78 17.59Q4.25 16.75 4.25 15L4.25 9Q4.25 7.25 5.78 6.41L10.47 3.84Q12 3 13.53 3.84Z" />;
const file = (
  <>
    <path d="M14.25 3.25h-6a4 4 0 0 0-4 4v9.5a4 4 0 0 0 4 4h7.5a4 4 0 0 0 4-4V8.75z" />
    <path d="M14.25 3.25v3.5a2 2 0 0 0 2 2h3.5" />
  </>
);
const check = (x: number, y: number) => <path d={`M${x} ${y}l2.25 2.25 4.5-4.75`} />;
const cross = (x: number, y: number, s = 4.5) => <path d={`M${x} ${y}l${s} ${s}M${x + s} ${y}l-${s} ${s}`} />;

/** Waiting, pending, in review (the pack's clock). */
export const ClockIcon = icon("Clock", (
  <>
    {ring}
    <path d="M12 6.75V12h4.75M6.75 12H8M12 16.5v1.25" />
  </>
));

/** Expired: a stopped clock, struck through. */
export const ClockOffIcon = icon("ClockOff", (
  <>
    {ring}
    <path d="M12 6.75V8M6.75 12H8M5.81 5.81l12.38 12.38" />
  </>
));

/** Completed, approved, done. */
export const CircleCheckIcon = icon("CircleCheck", (
  <>
    {ring}
    {check(8.5, 12.25)}
  </>
));

/** Rejected, declined. */
export const CircleXIcon = icon("CircleX", (
  <>
    {ring}
    {cross(9.75, 9.75)}
  </>
));

/** Cancelled. */
export const BanIcon = icon("Ban", (
  <>
    {ring}
    <path d="M5.81 5.81l12.38 12.38" />
  </>
));

/** Withdrawn (the pack's minus circle). */
export const CircleMinusIcon = icon("CircleMinus", (
  <>
    {ring}
    <path d="M8.25 12h7.5" />
  </>
));

/** Not submitted yet. */
export const CircleDashedIcon = icon("CircleDashed", <circle cx={12} cy={12} r={8.75} strokeDasharray="1.9 3.6" />);

/** A problem, an error. */
export const CircleAlertIcon = icon("CircleAlert", (
  <>
    {ring}
    <path d="M12 7.75v4.75" />
    {dot(12, 15.75)}
  </>
));

/** Information (the pack's "i" with its little serif and base). */
export const InfoIcon = icon("Info", (
  <>
    {ring}
    {dot(12, 8.25)}
    <path d="M11 11.25h1V16M10.5 16h3" />
  </>
));

/** Warning, low stock (the pack's triangle). */
export const TriangleAlertIcon = icon("TriangleAlert", (
  <>
    <path d="M11.01 5.99L4.49 17.51Q3.5 19.25 5.5 19.25L18.5 19.25Q20.5 19.25 19.51 17.51L12.99 5.99Q12 4.25 11.01 5.99Z" />
    <path d="M12 9.75v3.75" />
    {dot(12, 16.25)}
  </>
));

/** Verified, always on (the pack's shield). */
export const ShieldCheckIcon = icon("ShieldCheck", (
  <>
    {shield}
    {check(9, 11.75)}
  </>
));

/** Removed by Muhrak. */
export const ShieldXIcon = icon("ShieldX", (
  <>
    {shield}
    {cross(10, 9.75, 4)}
  </>
));

/** Safety warning. */
export const ShieldAlertIcon = icon("ShieldAlert", (
  <>
    {shield}
    <path d="M12 8.25v3.75" />
    {dot(12, 15)}
  </>
));

/** Confirmed, accepted. */
export const ThumbsUpIcon = icon("ThumbsUp", (
  <>
    <path d="M7.25 10.25h-2a2 2 0 0 0-2 2v5.5a2 2 0 0 0 2 2h2z" />
    <path d="M7.25 10.25l3.6-6.05a1.6 1.6 0 0 1 2.95 1.05l-.6 3.75h4.6a2.2 2.2 0 0 1 2.15 2.65l-1.2 6.1a2.5 2.5 0 0 1-2.45 2.0H7.25" />
  </>
));

/** Packed: a box. */
export const PackageIcon = icon("Package", (
  <>
    {box}
    <path d="M4.5 7.75L12 12l7.5-4.25M12 12v8.75" />
  </>
));

/** Delivered. */
export const PackageCheckIcon = icon("PackageCheck", (
  <>
    {box}
    {check(8.75, 12)}
  </>
));

/** Refused at delivery, out of stock. */
export const PackageXIcon = icon("PackageX", (
  <>
    {box}
    {cross(9.75, 9.75)}
  </>
));

/** Shipped, on its way. */
export const TruckIcon = icon("Truck", (
  <>
    <path d="M5.25 16.75H4.5A1.75 1.75 0 0 1 2.75 15V7A1.75 1.75 0 0 1 4.5 5.25h8A1.75 1.75 0 0 1 14.25 7v9.75M8.75 16.75h6.5" />
    <path d="M14.25 9h3.6l2.9 3.4V16a.75.75 0 0 1-.75.75h-1.25" />
    <circle cx={7} cy={16.75} r={1.75} />
    <circle cx={17} cy={16.75} r={1.75} />
  </>
));

/** Awaiting payment, to pay. */
export const WalletIcon = icon("Wallet", (
  <>
    <rect x={3.25} y={6.25} width={17.5} height={13.5} rx={3.5} />
    <path d="M6.5 6.25l8.4-2.65a1.5 1.5 0 0 1 1.95 1.1l.35 1.55M20.75 10.75h-3.5a2 2 0 0 0 0 4h3.5" />
  </>
));

/** Superseded, refunded: a turn back. */
export const RotateIcon = icon("Rotate", (
  <>
    <path d="M3.25 12A8.75 8.75 0 1 0 12 3.25a9.5 9.5 0 0 0-6.55 2.67L3.25 8.1" />
    <path d="M3.25 3.75V8.1h4.35" />
  </>
));

/** On (AI switch). */
export const PowerIcon = icon("Power", <path d="M12 3.75v7.5M17.19 6.99A7.75 7.75 0 1 1 6.81 6.99" />);

/** Off (AI switch). */
export const PowerOffIcon = icon("PowerOff", <path d="M12 3.75v4M17.19 6.99A7.75 7.75 0 0 1 18.9 16M15.6 19.6A7.75 7.75 0 0 1 6.81 6.99M3.75 3.75l16.5 16.5" />);

/** Draft (the pack's pencil with its line). */
export const PencilIcon = icon("Pencil", (
  <>
    <path d="M4.75 19.25l.9-4.1L15.6 5.2a2 2 0 0 1 2.85 0l.35.35a2 2 0 0 1 0 2.85l-9.95 9.95zM13.9 6.9l3.2 3.2" />
    <path d="M13.25 19.25h6.5" />
  </>
));

/** Uploaded, active quotation (the pack's file). */
export const FileCheckIcon = icon("FileCheck", (
  <>
    {file}
    {check(8.75, 14.5)}
  </>
));

/** Required, to upload. */
export const FileUpIcon = icon("FileUp", (
  <>
    {file}
    <path d="M12 17.25v-5.5M9.75 14L12 11.75 14.25 14" />
  </>
));

/** Changes needed. */
export const FileWarningIcon = icon("FileWarning", (
  <>
    {file}
    <path d="M12 11.25v3" />
    {dot(12, 17)}
  </>
));

/** Account active. */
export const UserCheckIcon = icon("UserCheck", (
  <>
    <circle cx={10} cy={7.75} r={3.75} />
    <path d="M3.75 19.75a6.25 6.25 0 0 1 10.1-4.9" />
    <path d="M15.25 17.5l1.75 1.75 3.25-3.5" />
  </>
));

/** Account suspended. */
export const UserXIcon = icon("UserX", (
  <>
    <circle cx={10} cy={7.75} r={3.75} />
    <path d="M3.75 19.75a6.25 6.25 0 0 1 10.1-4.9" />
    {cross(16, 15.25, 3.75)}
  </>
));

/** Email not verified. */
export const MailIcon = icon("Mail", (
  <>
    <rect x={3.25} y={5.25} width={17.5} height={13.5} rx={3.5} />
    <path d="M4 7.75l6.85 4.5a2 2 0 0 0 2.3 0L20 7.75" />
  </>
));

/** Quoted. */
export const ReceiptIcon = icon("Receipt", (
  <>
    <path d="M5.25 6.25a3 3 0 0 1 3-3h7.5a3 3 0 0 1 3 3v14.5l-2.25-1.5-2.25 1.5-2.25-1.5-2.25 1.5-2.25-1.5-2.25 1.5z" />
    <path d="M8.75 8.25h6.5M8.75 11.75h6.5M8.75 15.25h3.5" />
  </>
));

/** New request. */
export const InboxIcon = icon("Inbox", (
  <>
    <path d="M3.25 13.25v3.5a4 4 0 0 0 4 4h9.5a4 4 0 0 0 4-4v-3.5l-2.6-7.1a3 3 0 0 0-2.8-1.9H8.65a3 3 0 0 0-2.8 1.9z" />
    <path d="M3.25 13.25h4.5l1.5 2.5h5.5l1.5-2.5h4.5" />
  </>
));

/** Replied (the pack's share arrow, turned back). */
export const ReplyIcon = icon("Reply", <path d="M9.75 5.25L4.25 10.5l5.5 5.25M4.5 10.5h9.25a6 6 0 0 1 6 6v2.25" />);

/** Live (the pack's eye). */
export const EyeIcon = icon("Eye", (
  <>
    <path d="M2.75 12c1.9-4.1 5.3-6.75 9.25-6.75s7.35 2.65 9.25 6.75c-1.9 4.1-5.3 6.75-9.25 6.75S4.65 16.1 2.75 12z" />
    <circle cx={12} cy={12} r={3} />
  </>
));

/** Archived (the pack's archive box). */
export const ArchiveIcon = icon("Archive", (
  <>
    <rect x={3.25} y={3.75} width={17.5} height={4.25} rx={1.25} />
    <path d="M4.75 8v8.75a4 4 0 0 0 4 4h6.5a4 4 0 0 0 4-4V8" />
    <rect x={9} y={11.25} width={6} height={2.75} rx={1.375} />
  </>
));

/** Open, live post (the pack's broadcast mast). */
export const BroadcastIcon = icon("Broadcast", (
  <>
    <circle cx={12} cy={9.5} r={1.5} />
    <path d="M12 11v9.25M9.43 12.56a4 4 0 0 1 0-6.12M14.57 6.44a4 4 0 0 1 0 6.12M7.18 15.25a7.5 7.5 0 0 1 0-11.5M16.82 3.75a7.5 7.5 0 0 1 0 11.5" />
  </>
));

/** Working on it (spins with animate-spin). */
export const LoaderIcon = icon("Loader", <path d="M12 3.25A8.75 8.75 0 1 0 20.75 12" />);
