import React, { useEffect, useRef, useState } from 'react';
import { FileBadge, Truck, RefreshCw, ExternalLink, Search, ChevronLeft, ChevronRight, X, FileCheck2, Clock3, Download } from 'lucide-react';
import { useApp } from '../lib/ctx';
import { api, fmt, readError, request } from '../lib/api';
import { Head, Panel, Btn, Notice, Pill, PdfButton, AttachmentPanel, FormGrid, useLoad } from '../components/UI';
import './gstRegister.css';

const configs = {
  einvoice: { title: 'E-Invoices', single: 'E-Invoice', field: 'irn', icon: FileBadge, url: 'https://einvoice.gst.gov.in/', fields: [ ['irn','Invoice Reference Number (IRN)','text',64,true], ['ackNo','Acknowledgement number','text',30,true], ['ackDate','Acknowledgement date','date',null,true] ] },
  eway: { title: 'E-Way Bills', single: 'E-Way Bill', field: 'ewayBillNo', icon: Truck, url: 'https://ewaybillgst.gov.in/', fields: [ ['ewayBillNo','E-way bill number','text',14,true], ['ewayBillDate','Generated date','date',null,true], ['ewayValidUntil','Valid until (official date/time)','text',40,false], ['transporterId','Transporter ID','text',30,false], ['transportDistance','Distance (km)','number',null,false], ['vehicleNo','Vehicle number','text',40,false], ['transportMode','Transport mode','text',40,false] ] }
};
const typeNames = { INVOICE:'Tax invoice', DC:'Delivery challan', CREDIT_NOTE:'Credit note', DEBIT_NOTE:'Debit note' };
const hasReference = (row, config) => Boolean(row?.[config.field]);
const empty = { rows: [], total: 0, counts: { all: 0, recorded: 0, notRecorded: 0 }, pageSize: 25 };

function ReadOnlyFiles({ id }) {
  const files = useLoad(`/attachments?entity=SalesDocument&entityId=${id}`);
  const [error, setError] = useState('');
  async function download(file) {
    setError('');
    try {
      const { data } = await api.get(`/attachments/${file.id}/file`, { responseType: 'blob' });
      const url = URL.createObjectURL(data);
      const link = document.createElement('a'); link.href = url; link.download = file.originalName; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { setError(readError(e)); }
  }
  return <Panel title="Supporting documents"><Notice error={error || files.error}/>{files.loading ? <p>Loading files…</p> : files.data.length ? <div className="attachment-list">{files.data.map(file => <button key={file.id} onClick={() => download(file)}><Download size={15}/>{file.originalName}</button>)}</div> : <p className="subtle-note">No supporting files uploaded.</p>}</Panel>;
}

export default function GstRegisterPage({ pageKey }) {
  const kind = pageKey === 'e-way-bills' ? 'eway' : 'einvoice';
  const config = configs[kind], Icon = config.icon;
  const { can, company, changePage } = useApp();
  const [search, setSearch] = useState(''), [query, setQuery] = useState(''), [filter, setFilter] = useState('ALL'), [page, setPage] = useState(1), [revision, refresh] = useState(0);
  const [result, setResult] = useState(empty), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState('');
  const [selected, setSelected] = useState(null), [form, setForm] = useState({}), [busy, setBusy] = useState(false), [error, setError] = useState(''), [success, setSuccess] = useState('');
  const panelRef = useRef(null), active = useRef(true);
  const editable = can('sales.edit');
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setLoadError(''); setResult(empty);
    api.get('/sales/gst-register', { params: { kind, q: query, status: filter, page }, signal: controller.signal })
      .then(({ data }) => { if (!controller.signal.aborted) { if (page > 1 && !data.rows.length) setPage(Math.max(1, Math.ceil(data.total / data.pageSize))); else setResult(data); } })
      .catch(e => { if (!controller.signal.aborted) setLoadError(readError(e)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [kind, query, filter, page, revision]);
  useEffect(() => { if (selected?.id) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [selected?.id]);
  function open(row) {
    setSelected(row); setForm(Object.fromEntries(config.fields.map(([key]) => [key, row[key] ?? '']))); setError(''); setSuccess('');
  }
  function close() { setSelected(null); setError(''); }
  async function save(e) {
    e.preventDefault(); if (!selected || !editable || busy) return;
    setBusy(true); setError(''); setSuccess('');
    try {
      const payload = Object.fromEntries(config.fields.map(([key]) => [key, String(form[key] ?? '').trim()]));
      if (kind === 'einvoice' && !/^[0-9a-f]{64}$/i.test(payload.irn)) throw Error('Enter the official 64-character hexadecimal IRN.');
      if (kind === 'eway' && !/^\d{12}(?:\d{2})?$/.test(payload.ewayBillNo)) throw Error('Enter the official 12- or 14-digit e-way bill number.');
      if (kind === 'einvoice' && !/^\d+$/.test(payload.ackNo)) throw Error('Acknowledgement number must contain digits only.');
      // Send only this register's fields; never clear references belonging to the other register.
      const updated = await request('patch', `/sales/documents/${selected.id}/metadata`, payload);
      if (!active.current) return;
      setSelected(previous => ({ ...previous, ...updated }));
      setForm(Object.fromEntries(config.fields.map(([key]) => [key, updated[key] ?? ''])));
      setSuccess(`${config.single} references saved successfully.`); refresh(v => v + 1);
    } catch (e) { if (active.current) setError(readError(e)); }
    finally { if (active.current) setBusy(false); }
  }
  const changeFilter = value => { setFilter(value); setPage(1); };
  const pages = Math.max(1, Math.ceil(result.total / result.pageSize));
  const selectCards = [['ALL','Issued documents',result.counts.all,Icon], ['RECORDED','Reference recorded',result.counts.recorded,FileCheck2], ['NOT_RECORDED','Reference not recorded',result.counts.notRecorded,Clock3]];
  return <div className="gst-register">
    <Head title={config.title} description={`${company?.name || 'Selected company'} · Official reference register`} action={<a className="gst-portal" href={config.url} target="_blank" rel="noopener noreferrer">Official portal <ExternalLink size={16}/></a>}/>
    <div className="gst-guidance"><Icon size={22}/><div><strong>Record official {config.single} details</strong><p>Generate the document on the authorised portal, then save its reference and supporting file here. An unrecorded reference does not necessarily mean registration is legally required.</p></div><Btn kind="outline" small onClick={() => changePage('sales-docs')}>Go to invoices</Btn></div>
    <div className="gst-stats">{selectCards.map(([value,label,count,CardIcon]) => <button type="button" key={value} className={'gst-stat '+(filter===value?'selected':'')} aria-pressed={filter===value} disabled={busy} onClick={() => changeFilter(value)}><span className="gst-stat-icon"><CardIcon size={20}/></span><span><small>{label}</small><b>{loading || loadError ? '—' : count.toLocaleString('en-IN')}</b></span></button>)}</div>
    <Notice error={loadError}/>
    <Panel title={`${config.single} register`} subtitle="Only issued documents appear here. Drafts and voided documents are excluded." actions={<Btn kind="soft" small icon={RefreshCw} disabled={loading||busy} onClick={() => refresh(v=>v+1)}>Refresh</Btn>}>
      <div className="gst-toolbar"><form onSubmit={e=>{e.preventDefault();setQuery(search.trim());setPage(1);}}><div className="search-bar"><Search size={17}/><input aria-label="Search GST register" placeholder="Search number, client, project or reference" value={search} onChange={e=>setSearch(e.target.value)}/></div><Btn type="submit" kind="soft" disabled={busy}>Search</Btn>{(search||query)&&<Btn kind="outline" disabled={busy} onClick={()=>{setSearch('');setQuery('');setPage(1)}}>Clear</Btn>}</form><label className="gst-filter"><span>Reference status</span><select value={filter} disabled={busy} onChange={e=>changeFilter(e.target.value)}><option value="ALL">All documents</option><option value="RECORDED">Recorded</option><option value="NOT_RECORDED">Not recorded</option></select></label></div>
      <div className="table-scroll"><table className="data-table gst-table"><thead><tr><th>Document / date</th><th>Client / project</th><th>Total</th><th>Official reference</th><th>Status</th><th>Actions</th></tr></thead><tbody>{loading ? <tr><td colSpan={6} className="empty-cell">Loading register…</td></tr> : loadError ? <tr><td colSpan={6} className="empty-cell">Unable to load records. Refresh to retry.</td></tr> : !result.rows.length ? <tr><td colSpan={6} className="empty-cell">No issued documents match these filters.</td></tr> : result.rows.map(row => <tr key={row.id}><td><strong>{row.number}</strong><small>{typeNames[row.type] || row.type} · {row.date}</small></td><td><strong>{row.clientName || 'Client unavailable'}</strong><small>{row.projectName || 'No linked project'}</small></td><td className="gst-amount">₹ {fmt(row.total)}</td><td><span className="gst-reference" title={row[config.field] || ''}>{row[config.field] || '—'}</span><small>{kind==='einvoice' ? (row.ackDate ? `Ack: ${row.ackDate}` : '') : (row.ewayValidUntil ? `Valid until: ${row.ewayValidUntil}` : '')}</small></td><td><Pill tone={hasReference(row,config)?'good':'neutral'}>{hasReference(row,config)?'Recorded':'Not recorded'}</Pill></td><td><div className="gst-row-actions"><Btn small kind={hasReference(row,config)?'soft':'primary'} disabled={busy} onClick={()=>open(row)}>{!editable?'View details':hasReference(row,config)?'View / update':'Record details'}</Btn>{can('documents.view')&&<PdfButton entity="sales" id={row.id}/>}</div></td></tr>)}</tbody></table></div>
      <div className="gst-pagination"><span>{loading||loadError?'—':result.total?`${(page-1)*result.pageSize+1}–${Math.min(page*result.pageSize,result.total)} of ${result.total} documents`:'0 documents'}</span><div><Btn kind="outline" small icon={ChevronLeft} disabled={page<=1||loading||busy} onClick={()=>setPage(p=>p-1)}>Previous</Btn><span>Page {page} / {pages}</span><Btn kind="outline" small icon={ChevronRight} disabled={page>=pages||loading||busy||!!loadError} onClick={()=>setPage(p=>p+1)}>Next</Btn></div></div>
    </Panel>
    {selected&&<div ref={panelRef} className="gst-editor" key={selected.id}><Panel title={`${config.single} details · ${selected.number}`} subtitle={`${selected.clientName || 'Client'} · ${selected.projectName || 'No linked project'}`} actions={<Btn kind="outline" small icon={X} disabled={busy} onClick={close}>Close</Btn>}><Notice error={error} success={success}/><div className="gst-editor-summary"><span>Document date <b>{selected.date}</b></span><span>Client GSTIN <b>{selected.clientGstin || 'Not available'}</b></span><span>Invoice total <b>₹ {fmt(selected.total)}</b></span></div>{kind==='eway'&&selected.irn&&<p className="subtle-note">Linked E-Invoice IRN (read-only): {selected.irn}</p>}<form onSubmit={save}><FormGrid>{config.fields.map(([key,label,type,maxLength,required])=><label className="field" key={key}><span>{label}{required&&' *'}</span><input type={type} maxLength={maxLength||undefined} min={type==='number'?0:undefined} step={type==='number'?'0.01':undefined} required={required} readOnly={!editable||busy||(key===config.field&&hasReference(selected,config))} value={form[key]??''} onChange={e=>setForm(f=>({...f,[key]:e.target.value}))}/></label>)}</FormGrid>{hasReference(selected,config)&&<p className="subtle-note">The recorded reference is locked. Verify corrections or cancellation through the official portal first.</p>}{editable&&<div className="form-actions"><Btn type="submit" disabled={busy}>{busy?'Saving…':'Save official references'}</Btn></div>}</form></Panel>{can('documents.view')&&(can('documents.edit')?<AttachmentPanel entity="SalesDocument" id={selected.id}/>:<ReadOnlyFiles id={selected.id}/>)}</div>}
  </div>;
}
