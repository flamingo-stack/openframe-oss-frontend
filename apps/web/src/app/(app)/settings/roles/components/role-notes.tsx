/** How roles work, under the levels (the approved prototype's words). */
const NOTES = [
  {
    title: 'Mingo acts as the person',
    text: 'Mingo proposes anything, but runs only what the person asking may do, and only if their Mingo level is Manage. An action above the role is refused, with the area and level it needs. Guardrail approvals stay as they are and reach only people who may do the action.',
  },
  {
    title: 'Levels depend on each other',
    text: 'Manage on Script runs, Software and Monitoring needs Devices at View, a session needs a device, unattended access needs sessions, a cloud tenant needs its customer. Raising one raises what it needs; lowering one lowers what needed it, to the highest level still allowed: with Devices at None, Script runs goes from Manage to View. Nothing is saved until you press Save.',
  },
  {
    title: 'Nobody hands out more than they hold',
    text: 'You can set a level on a role only up to your own level on that area, and give a role only if every level in it is at or below yours. The role you hold is edited by someone above you, never by you. Only an Owner changes an Owner; ownership is transferred, never given.',
  },
];

export function RoleNotes() {
  return (
    <div className="grid gap-[var(--spacing-system-m)] content-lg:grid-cols-3">
      {NOTES.map(({ title, text }) => (
        <section
          key={title}
          aria-label={title}
          className="flex flex-col gap-[var(--spacing-system-xxs)] rounded-md border border-ods-border p-[var(--spacing-system-m)]"
        >
          <h3 className="text-ods-text-primary text-h4">{title}</h3>
          <p className="text-ods-text-secondary text-h6">{text}</p>
        </section>
      ))}
    </div>
  );
}
