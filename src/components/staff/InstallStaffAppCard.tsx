import { InstallAppCard } from "@/components/pwa/InstallAppCard";

// Staff page as an app: the per-staff manifest (staff/[token]/manifest.webmanifest)
// makes the installed icon open this person's own page. This card is how staff
// find out they can install it.

export const STAFF_INSTALL_DISMISS_KEY = "staff-install-dismissed-at";

export function InstallStaffAppCard() {
  return (
    <InstallAppCard
      appName="Staff"
      description="Add this page to your home screen. It opens like an app, straight to your page, with no link to find."
      dismissKey={STAFF_INSTALL_DISMISS_KEY}
      label="Install the staff app"
      menuSteps={
        <>
          Tap the <strong>⋮</strong> menu at the top of Chrome, then <strong>Install app</strong> or{" "}
          <strong>Add to Home screen</strong>.
        </>
      }
      title="Get the staff app"
    />
  );
}
