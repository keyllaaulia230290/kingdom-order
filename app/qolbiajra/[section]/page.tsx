import { notFound, redirect } from 'next/navigation';
import QolbiAjraDashboard from '../dashboard';
import { isQolbiAjraAuthorized } from '@/lib/qolbiajra-auth';

export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ section: string }> };
export default async function QolbiAjraSection({ params }: Props) {
  if (!await isQolbiAjraAuthorized()) redirect('/qolbiajra/login');
  const { section } = await params;
  if (!['orders', 'payments', 'customers', 'maintenance', 'worker', 'finance', 'settings'].includes(section)) notFound();
  return <QolbiAjraDashboard section={section} />;
}
