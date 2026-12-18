import { OwnersTableClient } from "@/components/OwnersTableClient";

export default function OwnersListPage() {
  return (
    <OwnersTableClient
      filter="all"
      title="Daftar Owner"
      subtitle="Kelola seluruh akun Owner, ID Akses, status bot, perpanjangan masa aktif, dan aktivitas."
    />
  );
}
