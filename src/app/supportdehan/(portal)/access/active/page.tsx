import { OwnersTableClient } from "@/components/OwnersTableClient";

export default function ActiveAccessPage() {
  return (
    <OwnersTableClient
      filter="active"
      accessFocused={true}
      title="Akses Aktif"
      subtitle="Daftar Owner dengan lisensi AKTIF atau PERMANEN yang diizinkan mengakses Dashboard."
    />
  );
}
