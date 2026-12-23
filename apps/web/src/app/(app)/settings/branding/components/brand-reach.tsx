/** Where the brand reaches on a device, and where it does not: told up front, so nobody finds out from a customer. */

interface ReachItem {
  where: string;
  what: string;
}

const CHANGES: ReachItem[] = [
  {
    where: 'Windows',
    what: 'the tray icon and its tooltip, the name and icon in the Start menu, the taskbar icon, the notification sender',
  },
  { where: 'macOS', what: 'the menu bar icon and its tooltip, the Dock icon while Fae is running' },
  { where: 'Fae window', what: 'the title, the app icon and name at the top, the welcome screen, the Brand Color' },
];

const STAYS_OPENFRAME: ReachItem[] = [
  {
    where: 'macOS',
    what: "the Dock and Cmd-Tab labels, Force Quit, Activity Monitor, the Dock's recent-apps tile, and the icon on Fae's own notifications",
  },
  {
    where: 'macOS',
    what: "the app icon wherever Fae isn't running: Finder and the Applications folder, Spotlight, a Dock tile the user pinned while Fae is quit, the Apps view",
  },
  { where: 'Windows', what: 'the Task Manager name' },
  {
    where: 'Windows',
    what: 'taskbar pins: an existing pin gets the new icon, but keeps the name it was pinned with, so pins made before a rebrand still show the old product name, or OpenFrame',
  },
  {
    where: 'Everywhere',
    what: 'the code signature (Flamingo, seen in Get Info, Gatekeeper and Privacy & Security), the com.openframe.* identifiers (Login Items, Keychain, uninstaller) and the legal text',
  },
];

export function BrandReach() {
  return (
    <div className="grid gap-[var(--spacing-system-l)] content-md:grid-cols-2">
      <ReachCard title="Changes on every device" items={CHANGES} />
      <ReachCard title="Stays OpenFrame" items={STAYS_OPENFRAME} />
    </div>
  );
}

function ReachCard({ title, items }: { title: string; items: ReachItem[] }) {
  return (
    <section className="flex flex-col gap-[var(--spacing-system-sf)] rounded-md border border-ods-border bg-ods-card p-[var(--spacing-system-m)]">
      <h2 className="text-ods-text-primary text-h3">{title}</h2>
      <ul className="flex list-disc flex-col gap-[var(--spacing-system-xs)] pl-[var(--spacing-system-m)] text-ods-text-secondary text-h6">
        {items.map(item => (
          <li key={item.what}>
            <span className="text-ods-text-primary">{item.where}:</span> {item.what}
          </li>
        ))}
      </ul>
    </section>
  );
}
