import { RedrawAfterNavigation } from "@/components/admin/RedrawAfterNavigation";

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <RedrawAfterNavigation />
      {children}
    </>
  );
}
