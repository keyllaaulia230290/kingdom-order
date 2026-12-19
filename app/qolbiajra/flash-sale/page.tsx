import { redirect } from 'next/navigation';
import { isQolbiAjraAuthorized } from '@/lib/qolbiajra-auth';
export const dynamic='force-dynamic';
export default async function FlashSaleAdminEntry(){if(!await isQolbiAjraAuthorized())redirect('/qolbiajra/login');redirect('/calonpengusahasuksessebelum20tahun/flash-sale')}
