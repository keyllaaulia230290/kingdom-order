import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { isQolbiAjraAuthorized } from '@/lib/qolbiajra-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!await isQolbiAjraAuthorized()) return NextResponse.json({ error: 'Tidak memiliki akses.' }, { status: 403 });
  try {
    const db = getSupabaseAdmin();
    const section = request.nextUrl.searchParams.get('section') || 'overview';
    if (section === 'worker') {
      const [heartbeatResult, jobsResult, logsResult] = await Promise.all([
        db.schema("rss").from('worker_heartbeats').select('*').order('last_seen_at', { ascending: false }).limit(20),
        db.schema("rss").from('supplier_jobs').select('*').order('created_at', { ascending: false }).limit(100),
        db.schema("rss").from('supplier_logs').select('*').order('created_at', { ascending: false }).limit(100),
      ]);
      if (heartbeatResult.error) throw heartbeatResult.error;
      if (jobsResult.error) throw jobsResult.error;
      if (logsResult.error) throw logsResult.error;
      return NextResponse.json({ data: jobsResult.data || [], heartbeats: heartbeatResult.data || [], logs: logsResult.data || [] }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (section === 'finance') {
      const [txResult, expenseResult, orderResult, productResult] = await Promise.all([
        db.schema("rss").from('transactions').select('id,order_number,total,payment_status,created_at,paid_at').order('created_at', { ascending: false }).limit(1000),
        db.schema("rss").from("expenses").select('*').order('spent_at', { ascending: false }).limit(500),
        db.schema("rss").from('orders').select('transaction_id,product_code,quantity').limit(5000),
        db.schema("rss").from('products').select('code,cost_price'),
      ]);
      if (txResult.error) throw txResult.error;
      if (expenseResult.error) throw expenseResult.error;
      if (orderResult.error) throw orderResult.error;
      if (productResult.error) throw productResult.error;
      const transactions = txResult.data || [];
      const expenses = expenseResult.data || [];
      const paidIds = new Set(transactions.filter(row => row.payment_status === 'paid').map(row => row.id));
      const costMap = new Map<string, number>((productResult.data || []).map((row) => [String(row.code), Number(row.cost_price || 0)]));
      const cogs = (orderResult.data || []).filter((row) => paidIds.has(row.transaction_id)).reduce((sum: number, row) => sum + (costMap.get(String(row.product_code)) || 0) * Number(row.quantity || 1), 0);
      const revenue = transactions.filter(row => row.payment_status === 'paid').reduce((sum, row) => sum + Number(row.total || 0), 0);
      const expenseTotal = expenses.reduce((sum, row) => sum + Number(row.amount || 0), 0);
      const grossProfit = revenue - cogs;
      return NextResponse.json({ data: expenses, transactions, stats: { revenue, cogs, grossProfit, expenses: expenseTotal, net: grossProfit - expenseTotal, paidTransactions: transactions.filter(row => row.payment_status === 'paid').length } }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (section === 'customers') {
      const { data, error } = await db.schema("rss").from('customers').select('id,name,whatsapp,created_at,transactions(total,payment_status)').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      const enriched = (data || []).map((row) => ({ ...row, total_orders: row.transactions?.length || 0, total_spent: (row.transactions || []).filter((tx) => tx.payment_status === 'paid').reduce((sum: number, tx) => sum + Number(tx.total || 0), 0) }));
      return NextResponse.json({ data: enriched }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (section === 'orders') {
      const { data, error } = await db.schema("rss").from('orders').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      const ids = [...new Set((data || []).map(row => row.transaction_id).filter(Boolean))];
      const { data: txs, error: txError } = ids.length ? await db.schema("rss").from('transactions').select('id,order_number,customer_id,payment_status,total,created_at,paid_at').in('id', ids) : { data: [], error: null };
      if (txError) throw txError;
      const customerIds = [...new Set((txs || []).map(row => row.customer_id).filter(Boolean))];
      const { data: customers, error: customerError } = customerIds.length ? await db.schema("rss").from('customers').select('id,name,whatsapp').in('id', customerIds) : { data: [], error: null };
      if (customerError) throw customerError;
      const customerMap = new Map((customers || []).map(row => [row.id, row]));
      const txMap = new Map((txs || []).map(row => [row.id, { ...row, customer: customerMap.get(row.customer_id) || null }]));
      return NextResponse.json({ data: (data || []).map(row => ({ ...row, transaction: txMap.get(row.transaction_id) || null })) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (section === 'payments') {
      const { data, error } = await db.schema("rss").from('transactions').select('*').order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      const customerIds = [...new Set((data || []).map(row => row.customer_id).filter(Boolean))];
      const { data: customers, error: customerError } = customerIds.length ? await db.schema("rss").from('customers').select('id,name,whatsapp').in('id', customerIds) : { data: [], error: null };
      if (customerError) throw customerError;
      const map = new Map((customers || []).map(row => [row.id, row]));
      return NextResponse.json({ data: (data || []).map(row => ({ ...row, customer: map.get(row.customer_id) || null })) }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const [txResult, orderResult, customerResult] = await Promise.all([
      db.schema("rss").from('transactions').select('*').order('created_at', { ascending: false }).limit(500),
      db.schema("rss").from('orders').select('*').order('created_at', { ascending: false }).limit(500),
      db.schema("rss").from('customers').select('id').limit(10000),
    ]);
    if (txResult.error) throw txResult.error;
    if (orderResult.error) throw orderResult.error;
    if (customerResult.error) throw customerResult.error;
    const transactions = txResult.data || [];
    const orders = orderResult.data || [];
    const paid = transactions.filter(row => String(row.payment_status).toLowerCase() === 'paid');
    const sum = paid.reduce((total, row) => total + Number(row.total || 0), 0);
    const recent = transactions.slice(0, 8);
    const ids = [...new Set(recent.map(row => row.customer_id).filter(Boolean))];
    const { data: customers, error: customerError } = ids.length ? await db.schema("rss").from('customers').select('id,name,whatsapp').in('id', ids) : { data: [], error: null };
    if (customerError) throw customerError;
    const map = new Map((customers || []).map(row => [row.id, row]));
    return NextResponse.json({ stats: { revenue: sum, transactions: transactions.length, paid: paid.length, pending: transactions.filter(row => String(row.payment_status).toLowerCase() === 'waiting_payment').length, orders: orders.length, customers: customerResult.data?.length || 0 }, recent: recent.map(row => ({ ...row, customer: map.get(row.customer_id) || null })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('QolbiAjra data error:', error);
    return NextResponse.json({ error: 'Gagal mengambil data. Periksa nama kolom dan konfigurasi database.' }, { status: 500 });
  }
}
