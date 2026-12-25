import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { useSpace } from '../hooks/useSpace';
import { t } from '../i18n';

/** Réduit le logo (max 300 px de large) en data-URL < 150 Ko ; null si impossible. */
function shrinkLogo(file) {
  return new Promise((resolve) => {
    const img = new Image();
    const src = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, 300 / img.width, 150 / img.height);
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(src);
      let out = c.toDataURL('image/png');
      if (out.length > 140000) out = c.toDataURL('image/jpeg', 0.8);
      resolve(out.length <= 140000 ? out : null);
    };
    img.onerror = () => { URL.revokeObjectURL(src); resolve(null); };
    img.src = src;
  });
}

const blank = { legal_name: '', address: '', tax_id: '', phone: '', vat_enabled: false, vat_default_rate: '0', prefix: 'F', credit_prefix: 'AV', payment_terms: '', footer: '', legal_form: '', capital: '', rc: '', patente: '', cnss: '', rib: '', default_payment_mode: '', late_penalty: '', early_discount: '', extra_fields: [], logo: '' };

/** Réglages de facturation d'une activité : identité sur les factures, TVA facultative (taux saisi par le patron), préfixe du numéro. */
function InvoiceSettingsPanel({ onSaved }) {
  const { spaceId, currentSpace } = useSpace();
  const [form, setForm] = useState(blank);
  const [exists, setExists] = useState(false);
  const [counter, setCounter] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    let off = false;
    (async () => {
      const { data } = await supabase.from('invoice_settings').select('*').eq('space_id', spaceId).maybeSingle();
      if (off) return;
      if (data) {
        setExists(true);
        setCounter({ year: data.counter_year, next: data.next_number });
        setForm({
          legal_name: data.legal_name ?? '', address: data.address ?? '', tax_id: data.tax_id ?? '', phone: data.phone ?? '',
          vat_enabled: !!data.vat_enabled, vat_default_rate: String(data.vat_default_rate ?? 0), prefix: data.prefix ?? 'F', credit_prefix: data.credit_prefix ?? 'AV',
          payment_terms: data.payment_terms ?? '', footer: data.footer ?? '',
          legal_form: data.legal_form ?? '', capital: data.capital ?? '', rc: data.rc ?? '', patente: data.patente ?? '', cnss: data.cnss ?? '', rib: data.rib ?? '',
          default_payment_mode: data.default_payment_mode ?? '', late_penalty: data.late_penalty ?? '', early_discount: data.early_discount ?? '',
          extra_fields: Array.isArray(data.extra_fields) ? data.extra_fields.map((f) => ({ label: f.label ?? '', value: f.value ?? '' })) : [],
          logo: data.logo ?? '',
        });
      } else {
        setExists(false);
        setForm({ ...blank, legal_name: currentSpace?.name ?? '' });
      }
      setLoaded(true);
    })();
    return () => { off = true; };
  }, [spaceId, currentSpace?.name, tick]);

  const save = async (e) => {
    e.preventDefault();
    setError(''); setDone('');
    const rate = Number(String(form.vat_default_rate).replace(',', '.'));
    const prefix = form.prefix.trim();
    if (!prefix || prefix.length > 10 || /[^A-Za-z0-9_-]/.test(prefix)) return setError(t('Le préfixe doit faire 1 à 10 caractères (lettres, chiffres, - ou _).'));
    const cprefix = form.credit_prefix.trim();
    if (!cprefix || cprefix.length > 10 || /[^A-Za-z0-9_-]/.test(cprefix)) return setError(t('Le préfixe des avoirs doit faire 1 à 10 caractères (lettres, chiffres, - ou _).'));
    if (cprefix.toLowerCase() === prefix.toLowerCase()) return setError(t('Le préfixe des avoirs doit être différent de celui des factures.'));
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) return setError(t('Le taux de TVA doit être entre 0 et 100 %.'));
    if (!form.legal_name.trim()) return setError(t('Indique le nom de ton entreprise : il apparaît sur les factures.'));
    const fields = {
      legal_name: form.legal_name.trim(), address: form.address.trim() || null, tax_id: form.tax_id.trim() || null, phone: form.phone.trim() || null,
      vat_enabled: form.vat_enabled, vat_default_rate: rate, prefix, credit_prefix: cprefix, payment_terms: form.payment_terms.trim() || null, footer: form.footer.trim() || null,
      legal_form: form.legal_form.trim() || null, capital: form.capital.trim() || null, rc: form.rc.trim() || null, patente: form.patente.trim() || null, cnss: form.cnss.trim() || null, rib: form.rib.trim() || null,
      default_payment_mode: form.default_payment_mode.trim() || null, late_penalty: form.late_penalty.trim() || null, early_discount: form.early_discount.trim() || null,
      extra_fields: form.extra_fields.filter((f) => f.label.trim() && f.value.trim()).map((f) => ({ label: f.label.trim(), value: f.value.trim() })),
      logo: form.logo || null,
    };
    setBusy(true);
    const res = exists
      ? await supabase.from('invoice_settings').update(fields).eq('space_id', spaceId)
      : await supabase.from('invoice_settings').insert({ ...fields, space_id: spaceId });
    setBusy(false);
    if (res.error) return setError(t("Impossible d'enregistrer les réglages."));
    setDone(t('Réglages enregistrés.'));
    setTick((n) => n + 1);
    onSaved?.();
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  if (!loaded) return <p className="hint">{t('Chargement...')}</p>;

  return (
    <form className="expense-form" onSubmit={save}>
      <h3>{t('Réglages de facturation')}</h3>
      <p className="hint">{t('Ces informations apparaissent sur tes factures. Rien n’est imposé : à vérifier avec votre comptable (mentions obligatoires, TVA).')}</p>
      {error && <p className="form-error">{error}</p>}
      {done && <p className="form-info">{done}</p>}
      <div className="form-group"><label htmlFor="is-name">{t('Nom de l’entreprise')}</label><input id="is-name" maxLength={120} value={form.legal_name} onChange={set('legal_name')} /></div>
      <div className="form-group"><label htmlFor="is-address">{t('Adresse')}</label><input id="is-address" maxLength={300} value={form.address} onChange={set('address')} /></div>
      <div className="form-row">
        <div className="form-group"><label htmlFor="is-taxid">{t('Identifiant fiscal / ICE (facultatif)')}</label><input id="is-taxid" maxLength={60} value={form.tax_id} onChange={set('tax_id')} /></div>
        <div className="form-group"><label htmlFor="is-phone">{t('Téléphone (facultatif)')}</label><input id="is-phone" maxLength={40} value={form.phone} onChange={set('phone')} /></div>
      </div>
      <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <input id="is-vat" type="checkbox" checked={form.vat_enabled} onChange={(e) => setForm({ ...form, vat_enabled: e.target.checked })} /> {t('Mes factures comportent la TVA')}
      </label>
      {form.vat_enabled && (
        <div className="form-group"><label htmlFor="is-rate">{t('Taux de TVA proposé par défaut (%)')}</label><input id="is-rate" type="text" inputMode="decimal" value={form.vat_default_rate} onChange={set('vat_default_rate')} /></div>
      )}
      <div className="form-group">
        <label htmlFor="is-prefix">{t('Préfixe du numéro')}</label>
        <input id="is-prefix" maxLength={10} value={form.prefix} onChange={set('prefix')} />
        <p className="hint">{t('Exemple de numéro : {example}. Le numéro est attribué automatiquement, sans trou, et repart à 1 chaque année.', { example: `${form.prefix.trim() || 'F'}-${new Date().getFullYear()}-${String(counter && counter.year === new Date().getFullYear() ? counter.next : 1).padStart(4, '0')}` })}</p>
      </div>
      <div className="form-group"><label htmlFor="is-cprefix">{t('Préfixe des avoirs')}</label><input id="is-cprefix" maxLength={10} value={form.credit_prefix} onChange={set('credit_prefix')} /></div>
      <h4>{t('Identité de l’entreprise (facultatif)')}</h4>
      <div className="form-row">
        <div className="form-group"><label htmlFor="is-form">{t('Forme juridique')}</label><input id="is-form" maxLength={60} value={form.legal_form} onChange={set('legal_form')} placeholder={t('Ex. : SARL, SA, auto-entrepreneur')} /></div>
        <div className="form-group"><label htmlFor="is-capital">{t('Capital')}</label><input id="is-capital" maxLength={60} value={form.capital} onChange={set('capital')} /></div>
      </div>
      <div className="form-row">
        <div className="form-group"><label htmlFor="is-rc">{t('RC (registre du commerce)')}</label><input id="is-rc" maxLength={60} value={form.rc} onChange={set('rc')} /></div>
        <div className="form-group"><label htmlFor="is-patente">{t('Patente / taxe professionnelle')}</label><input id="is-patente" maxLength={60} value={form.patente} onChange={set('patente')} /></div>
      </div>
      <div className="form-row">
        <div className="form-group"><label htmlFor="is-cnss">{t('N° CNSS')}</label><input id="is-cnss" maxLength={60} value={form.cnss} onChange={set('cnss')} /></div>
        <div className="form-group"><label htmlFor="is-rib">{t('RIB / coordonnées bancaires')}</label><input id="is-rib" maxLength={80} value={form.rib} onChange={set('rib')} /></div>
      </div>
      <div className="form-group">
        <label htmlFor="is-logo">{t('Logo (affiché en haut des factures)')}</label>
        {form.logo && <div><img src={form.logo} alt="" style={{ maxHeight: 60, maxWidth: 180 }} /> <button type="button" className="prod-action" onClick={() => setForm({ ...form, logo: '' })}>🗑 {t('Retirer le logo')}</button></div>}
        <input id="is-logo" type="file" accept="image/png,image/jpeg" onChange={async (e) => {
          const f = e.target.files?.[0]; e.target.value = '';
          if (!f) return;
          const url = await shrinkLogo(f);
          if (!url) return setError(t('Image illisible ou trop lourde. Essaie un autre logo.'));
          setError(''); setForm((cur) => ({ ...cur, logo: url }));
        }} />
      </div>
      <span className="field-label">{t('Autres rubriques à afficher (libres)')}</span>
      {form.extra_fields.map((f, i) => (
        <div key={i} className="form-row" data-extra={i}>
          <input aria-label={t('Titre')} placeholder={t('Titre (ex. : Agrément n°)')} maxLength={60} value={f.label} onChange={(e) => setForm({ ...form, extra_fields: form.extra_fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
          <input aria-label={t('Valeur')} placeholder={t('Valeur')} maxLength={120} value={f.value} onChange={(e) => setForm({ ...form, extra_fields: form.extra_fields.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
          <button type="button" className="prod-action" onClick={() => setForm({ ...form, extra_fields: form.extra_fields.filter((_, j) => j !== i) })}>🗑</button>
        </div>
      ))}
      {form.extra_fields.length < 20 && <button type="button" className="prod-action" onClick={() => setForm({ ...form, extra_fields: [...form.extra_fields, { label: '', value: '' }] })}>➕ {t('Ajouter une rubrique')}</button>}
      <h4>{t('Paiement')}</h4>
      <div className="form-group"><label htmlFor="is-mode">{t('Mode de paiement proposé (facultatif)')}</label><input id="is-mode" maxLength={60} value={form.default_payment_mode} onChange={set('default_payment_mode')} placeholder={t('Ex. : Virement, chèque, espèces')} /></div>
      <div className="form-group"><label htmlFor="is-late">{t('Pénalités de retard (facultatif)')}</label><input id="is-late" maxLength={300} value={form.late_penalty} onChange={set('late_penalty')} /></div>
      <div className="form-group"><label htmlFor="is-early">{t('Escompte pour paiement anticipé (facultatif)')}</label><input id="is-early" maxLength={300} value={form.early_discount} onChange={set('early_discount')} /></div>
      <div className="form-group"><label htmlFor="is-terms">{t('Conditions de paiement (facultatif)')}</label><input id="is-terms" maxLength={300} value={form.payment_terms} onChange={set('payment_terms')} placeholder={t('Ex. : Paiement à 30 jours')} /></div>
      <div className="form-group"><label htmlFor="is-footer">{t('Pied de page (facultatif)')}</label><input id="is-footer" maxLength={300} value={form.footer} onChange={set('footer')} placeholder={t('Ex. : Merci de votre confiance')} /></div>
      <button type="submit" className="prod-action" disabled={busy}>{t('Enregistrer')}</button>
    </form>
  );
}

export default InvoiceSettingsPanel;
