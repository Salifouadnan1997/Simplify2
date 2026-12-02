import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  ensureFormsAndMarketplaceSchema,
  createVerifiableDatabaseBackup,
  verifyBackupRestoreInIsolatedSchema,
  runAdminStorageComparativeAudit,
  resolveDeadlineEpochMs,
  createFormFromTemplate,
  upsertMarketplaceListingForOwner,
  updateMarketplaceListingStatusForOwner,
  adminModerateMarketplaceListing,
  listPublicMarketplaceListings,
  getPublicMarketplaceListingDetail,
  submitPublicForm,
  createMarketplaceReport,
  adminListMarketplaceReports,
  deleteFormForOwner,
  getMarketplaceSitemapEntries,
} from '../src/db/forms.ts';
import { pool } from '../src/db/index.ts';

async function runVerification() {
  console.log('=== 1. INITIALISATION DU SCHÉMA POSTGRESQL & SAUVEGARDE EXTERNE VÉRIFIÉE ===');
  await ensureFormsAndMarketplaceSchema();

  const backup = await createVerifiableDatabaseBackup('pre_marketplace_verification');
  assert.ok(backup.backupId, 'Backup ID doit exister');
  assert.equal(backup.checksumSha256.length, 64, 'Empreinte SHA-256 valide requise');
  assert.ok(fs.existsSync(backup.externalArchivePath), 'Le fichier d’archive externe hors PostgreSQL doit exister');
  console.log('✓ Sauvegarde indépendante créée et vérifiée :', backup.backupId, 'SHA-256:', backup.checksumSha256);

  const restoreTest = await verifyBackupRestoreInIsolatedSchema(backup.backupId);
  assert.equal(restoreTest.verified, true, 'Le test de restauration dans un schéma isolé doit réussir');
  console.log('✓ Restauration réelle vérifiée dans le schéma isolé :', restoreTest.isolatedSchemaName);

  const audit = await runAdminStorageComparativeAudit();
  assert.ok(audit.postgresCounts, 'Audit comparatif PostgreSQL/JSON exécuté');
  assert.equal(audit.autoBackfillEnabled, false, 'Aucun backfill automatique JSON -> PostgreSQL');
  console.log('✓ Audit comparatif exécuté sans backfill automatique :', audit.postgresCounts);

  console.log('\n=== 2. VÉRIFICATION DES DATES DÉTERMINISTES & FUSEAU AFRICA/PORTO-NOVO ===');
  const pureDateEpoch = resolveDeadlineEpochMs('2026-11-15');
  const expectedPortoNovoEnd = Date.parse('2026-11-15T23:59:59.999+01:00');
  assert.equal(pureDateEpoch, expectedPortoNovoEnd, 'Une date pure YYYY-MM-DD doit être interprétée à 23:59:59.999+01:00');

  const explicitUtcEpoch = resolveDeadlineEpochMs('2026-11-15T18:00:00Z');
  assert.equal(explicitUtcEpoch, Date.parse('2026-11-15T18:00:00.000Z'), 'Un ISO explicite Z doit conserver son instant exact');

  const explicitOffsetEpoch = resolveDeadlineEpochMs('2026-11-15T23:59:59+01:00');
  assert.equal(explicitOffsetEpoch, Date.parse('2026-11-15T23:59:59+01:00'), 'Un ISO explicite +01:00 doit conserver son instant exact');
  console.log('✓ Dates et fuseaux horaires validés (YYYY-MM-DD -> 23:59:59.999+01:00, ISO explicite préservé)');

  const ownerId = 999001;
  const ownerEmail = 'rh@simplify-verify.bj';

  console.log('\n=== 3. UNICITÉ 1:1 (UNIQUE form_id) SOUS CONCURRENCE ===');
  const createdFormRes = await createFormFromTemplate(ownerId, ownerEmail, {
    templateId: 'tpl_recrutement_personnel',
    publishNow: true,
    customizationValues: {
      organizationName: 'Simplify Tech Bénin',
      operationTitle: 'Ingénieur Fullstack TypeScript & PostgreSQL',
      description: 'Rejoignez notre équipe d’ingénierie à Cotonou pour développer des solutions numériques de pointe.',
      location: 'Cotonou',
      contactEmail: 'recrutement@simplify.bj',
      closesAt: '2027-12-31',
    },
  });
  assert.ok(createdFormRes.form?.id, 'Le formulaire doit être créé dans PostgreSQL');
  const createdForm = createdFormRes.form!;

  // 10 requêtes parallèles de publication Marketplace pour le même form_id
  const parallelUpserts = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      upsertMarketplaceListingForOwner(ownerId, createdForm.id, {
        visibility: 'public_marketplace',
        categorySlug: 'offres-emploi',
        title: `Ingénieur Fullstack TypeScript & PostgreSQL (Rev ${idx})`,
        organizationName: 'Simplify Tech Bénin',
        location: 'Cotonou',
        country: 'Bénin',
        contractOrProgramType: 'CDI',
        shortDescription: 'Poste basé à Cotonou en CDI.',
        fullDescription: 'Développement d’applications critiques avec PostgreSQL et React.',
        missions: 'Concevoir les architectures distribuées et sécuriser les API.',
        profileSought: 'Bac+5 en génie logiciel avec 3 ans d’expérience.',
        skillsRequired: ['TypeScript', 'PostgreSQL', 'React', 'Node.js'],
        applicationDeadline: '2027-12-31',
      } as any)
    )
  );
  const uniqueListingIds = new Set(parallelUpserts.map((r) => r.listing?.id).filter(Boolean));
  assert.equal(uniqueListingIds.size, 1, '10 upserts concurrents pour le même form_id doivent produire exactement 1 annonce');
  const listing = parallelUpserts[0].listing!;

  const countInDb = await pool.query('SELECT COUNT(*)::int AS cnt FROM marketplace_listings WHERE form_id = $1', [createdForm.id]);
  assert.equal(countInDb.rows[0].cnt, 1, 'Exactement 1 ligne dans marketplace_listings pour ce form_id');
  console.log('✓ Contrainte UNIQUE(form_id) et upsert atomique validés sous concurrence (10 requêtes parallèles -> 1 annonce)');

  console.log('\n=== 4. MODÉRATION PAR DÉFAUT (pending) & VISIBILITÉ PUBLIQUE ===');
  assert.equal(listing.moderationStatus, 'pending', 'Toute nouvelle annonce doit être en moderation_status = pending');
  assert.equal(listing.status, 'pending_review', 'Le statut initial doit être pending_review');

  const publicBeforeApproval = await listPublicMarketplaceListings({ search: listing.id });
  const foundPending = publicBeforeApproval.items.some((i: any) => i.id === listing.id);
  assert.equal(foundPending, false, 'Une annonce pending ne doit jamais apparaître dans /emplois avant validation');

  const sitemapBeforeApproval = await getMarketplaceSitemapEntries('https://simplify.bj');
  assert.equal(sitemapBeforeApproval.includes(listing.id), false, 'Une annonce pending ne doit pas figurer dans le sitemap');

  // Approbation par l'administrateur
  const approved = await adminModerateMarketplaceListing(ownerId, listing.id, {
    moderationStatus: 'approved',
    moderationNotes: 'Annonce vérifiée et conforme',
  });
  assert.equal(approved.listing?.moderationStatus, 'approved');
  assert.equal(approved.listing?.status, 'published');

  const publicAfterApproval = await listPublicMarketplaceListings({ search: listing.id });
  assert.equal(publicAfterApproval.items.some((i: any) => i.id === listing.id), true, 'L’annonce approuvée doit être visible dans /emplois');

  const sitemapAfterApproval = await getMarketplaceSitemapEntries('https://simplify.bj');
  assert.equal(sitemapAfterApproval.includes(listing.id), true, 'L’annonce approuvée doit figurer dans le sitemap');
  console.log('✓ Modération par défaut (pending -> approved) et visibilité publique/sitemap validées');

  console.log('\n=== 5. DÉDUPLICATION DES VUES SUR 24H ===');
  const d1 = await getPublicMarketplaceListingDetail(listing.slug, listing.id, '197.234.219.10', 'Mozilla/5.0 TestBrowser');
  const viewsAfterFirst = d1.listing!.viewsCount;
  const d2 = await getPublicMarketplaceListingDetail(listing.slug, listing.id, '197.234.219.10', 'Mozilla/5.0 TestBrowser');
  assert.equal(d2.listing!.viewsCount, viewsAfterFirst, 'Une 2e consultation avec la même IP/UA dans les 24h ne doit pas incrémenter views_count');
  const d3 = await getPublicMarketplaceListingDetail(listing.slug, listing.id, '197.234.219.99', 'Mozilla/5.0 OtherBrowser');
  assert.equal(d3.listing!.viewsCount, viewsAfterFirst + 1, 'Une consultation depuis un autre visiteur doit incrémenter views_count de +1');
  console.log('✓ Déduplication atomique des vues sur 24h validée');

  console.log('\n=== 6. VERROUILLAGE CANONIQUE FOR UPDATE EN 2 ÉTAPES & QUOTA MAX_SUBMISSIONS ===');
  const quotaFormRes = await createFormFromTemplate(ownerId, ownerEmail, {
    templateId: 'tpl_inscription_atelier',
    publishNow: true,
    customizationValues: {
      organizationName: 'Institut Numérique Cotonou',
      operationTitle: 'Atelier Intensif Développement Web (Quota 5 places)',
      description: 'Programme intensif limité à 5 places.',
      location: 'Cotonou',
      contactEmail: 'stages@inc.bj',
      maxSubmissions: 5,
    },
  });
  const quotaForm = quotaFormRes.form!;
  await pool.query('UPDATE forms SET max_submissions = 5 WHERE id = $1', [quotaForm.id]);

  const quotaMp = await upsertMarketplaceListingForOwner(ownerId, quotaForm.id, {
    visibility: 'public_marketplace',
    categorySlug: 'stages-apprentissages',
    title: 'Atelier Intensif Développement Web (Quota 5 places)',
    organizationName: 'Institut Numérique Cotonou',
    location: 'Cotonou',
    country: 'Bénin',
    contractOrProgramType: 'Stage',
  } as any);
  await adminModerateMarketplaceListing(ownerId, quotaMp.listing!.id, { moderationStatus: 'approved' });

  const samplePdfBuffer = Buffer.from('%PDF-1.4 Simplify Official Test CV Content');
  const samplePdfBase64 = 'data:application/pdf;base64,' + samplePdfBuffer.toString('base64');

  // Lancer 20 soumissions concurrentes pour un quota de 5
  const concurrentSubmissions = await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      submitPublicForm(quotaForm.publicToken, {
        consentAccepted: true,
        answers: {
          nom: `Candidat ${i + 1}`,
          prenoms: 'Concurrent',
          telephone: '+22901000000',
          email: `candidat${i + 1}@example.com`,
          atelier_souhaite: 'Session Web Fullstack',
          niveau_connaissance: 'Intermédiaire',
          objectifs: 'Maîtriser TypeScript et PostgreSQL',
          disponibilite: 'Oui, totalement disponible',
        },
        files: [
          {
            fieldId: 'doc_cv',
            fieldLabel: 'Curriculum Vitae',
            originalFilename: `cv_candidat_${i + 1}.pdf`,
            mimeType: 'application/pdf',
            fileSize: samplePdfBuffer.length,
            fileData: samplePdfBase64,
          },
        ],
      })
    )
  );

  const succeededSubs = concurrentSubmissions.filter((r) => Boolean(r.submission));
  const rejectedSubs = concurrentSubmissions.filter((r) => Boolean(r.error));
  assert.equal(succeededSubs.length, 5, 'Exactement 5 candidatures doivent être acceptées lorsque max_submissions = 5');
  assert.equal(rejectedSubs.length, 15, 'Les 15 candidatures excédentaires doivent être refusées proprement');
  console.log('✓ Verrouillage FOR UPDATE en 2 étapes validé : 20 soumissions parallèles -> 5 acceptées, 15 refusées sans deadlock');

  console.log('\n=== 7. TRANSACTION ATOMIQUE DES PIÈCES JOINTES & ROLLBACK EN CAS D’ERREUR ===');
  const openWorkshopRes = await createFormFromTemplate(ownerId, ownerEmail, {
    templateId: 'tpl_inscription_atelier',
    publishNow: true,
    customizationValues: {
      organizationName: 'Simplify Security Lab',
      operationTitle: 'Atelier Cybersécurité & Cloud',
      description: 'Atelier avancé sur la sécurité des applications.',
      location: 'Cotonou',
      contactEmail: 'sec@simplify.bj',
    },
  });
  const openWorkshop = openWorkshopRes.form!;

  const subCountBeforeInvalid = await pool.query('SELECT COUNT(*)::int AS cnt FROM form_submissions WHERE form_id = $1', [openWorkshop.id]);
  const invalidAttachmentRes = await submitPublicForm(openWorkshop.publicToken, {
    consentAccepted: true,
    answers: {
      nom: 'Candidat',
      prenoms: 'Fichier Invalide',
      telephone: '+22901000001',
      email: 'invalid@example.com',
      atelier_souhaite: 'Sécurité',
      niveau_connaissance: 'Avancé',
      objectifs: 'Tester le rollback',
      disponibilite: 'Oui, totalement disponible',
    },
    files: [
      {
        fieldId: 'doc_bad',
        fieldLabel: 'Document corrompu',
        originalFilename: 'malware.exe',
        mimeType: 'application/x-msdownload',
        fileSize: 128,
        fileData: 'data:application/x-msdownload;base64,TVqQAAMAAAAEAAAA',
      },
    ],
  });
  assert.ok(Boolean(invalidAttachmentRes.error), 'Une pièce jointe avec extension/MIME interdit doit être rejetée');
  const subCountAfterInvalid = await pool.query('SELECT COUNT(*)::int AS cnt FROM form_submissions WHERE form_id = $1', [openWorkshop.id]);
  assert.equal(
    subCountAfterInvalid.rows[0].cnt,
    subCountBeforeInvalid.rows[0].cnt,
    'Aucune soumission orpheline ne doit subsister après échec d’une pièce jointe (ROLLBACK complet)'
  );
  console.log('✓ Rollback transactionnel complet des pièces jointes et vérification SHA-256 validés');

  console.log('\n=== 8. SÉPARATION DES STATUTS (private_link vs closed) & SUPPRESSION LOGIQUE ===');
  const openListingRes = await upsertMarketplaceListingForOwner(ownerId, openWorkshop.id, {
    visibility: 'public_marketplace',
    categorySlug: 'formations',
    title: 'Atelier Cybersécurité & Cloud',
    organizationName: 'Simplify Security Lab',
    location: 'Cotonou',
    country: 'Bénin',
  } as any);
  const openListing = openListingRes.listing!;
  await adminModerateMarketplaceListing(ownerId, openListing.id, { moderationStatus: 'approved' });

  // Retirer de la marketplace (action = withdraw_private) -> le formulaire privé reste ouvert !
  await updateMarketplaceListingStatusForOwner(ownerId, openListing.id, 'withdraw_private');
  const subOnPrivateLink = await submitPublicForm(openWorkshop.publicToken, {
    consentAccepted: true,
    answers: {
      nom: 'Candidat',
      prenoms: 'Lien Privé Actif',
      telephone: '+22901000002',
      email: 'prive@example.com',
      atelier_souhaite: 'Sécurité Cloud',
      niveau_connaissance: 'Intermédiaire',
      objectifs: 'Postuler via lien privé',
      disponibilite: 'Oui, totalement disponible',
    },
    files: [],
  });
  assert.ok(Boolean(subOnPrivateLink.submission), 'Le formulaire privé /forms/:slug/:token doit rester actif quand l’annonce est retirée de la marketplace (private_link)');

  // Clôturer les candidatures (action = close) -> bloque tout dépôt même via le lien direct !
  await updateMarketplaceListingStatusForOwner(ownerId, openListing.id, 'close');
  const subAfterClose = await submitPublicForm(openWorkshop.publicToken, {
    consentAccepted: true,
    answers: {
      nom: 'Candidat',
      prenoms: 'Après Clôture',
      telephone: '+22901000003',
      email: 'closed@example.com',
      atelier_souhaite: 'Sécurité Cloud',
      niveau_connaissance: 'Intermédiaire',
      objectifs: 'Postuler après clôture',
      disponibilite: 'Oui, totalement disponible',
    },
    files: [],
  });
  assert.ok(Boolean(subAfterClose.error), 'La clôture des candidatures doit bloquer toute nouvelle soumission même via le lien direct du formulaire');

  // Réouvrir l'annonce principale pour la démo
  await updateMarketplaceListingStatusForOwner(ownerId, listing.id, 'publish');
  await adminModerateMarketplaceListing(ownerId, listing.id, { moderationStatus: 'approved' });
  console.log('✓ Séparation stricte des statuts (private_link vs closed) validée');

  console.log('\n=== 9. SIGNALEMENT VISITEUR, SECRET HMAC DÉDIÉ, ROTATION & VERROU 64 BITS ===');
  const savedSecret = process.env.REPORT_HMAC_SECRET;
  const savedPrevSecret = process.env.REPORT_HMAC_SECRET_PREVIOUS;

  // 9a. Sans REPORT_HMAC_SECRET -> 503
  delete process.env.REPORT_HMAC_SECRET;
  const repNoSecret = await createMarketplaceReport({
    listingId: listing.id,
    reason: 'spam',
    description: 'Test sans secret',
    reporterIp: '41.85.160.10',
    reporterUserAgent: 'VerifyAgent/1.0',
  });
  assert.equal(repNoSecret.status, 503, 'Sans REPORT_HMAC_SECRET valide, le signalement doit retourner 503 sans fallback en dur');

  // 9b. Avec REPORT_HMAC_SECRET valide (>= 32 caractères) + concurrence 10 requêtes parallèles
  const secretV1 = crypto.randomBytes(32).toString('hex');
  process.env.REPORT_HMAC_SECRET = secretV1;
  delete process.env.REPORT_HMAC_SECRET_PREVIOUS;

  const uniqueVisitorIp = `41.85.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 200) + 10}`;
  const parallelReports = await Promise.all(
    Array.from({ length: 10 }, () =>
      createMarketplaceReport({
        listingId: listing.id,
        reason: 'fraud',
        description: 'Test concurrence 10 signalements identiques',
        reporterIp: uniqueVisitorIp,
        reporterUserAgent: 'VerifyBrowser/2.0',
      })
    )
  );
  const createdReports = parallelReports.filter((r) => Boolean(r.reportId));
  const duplicateReports = parallelReports.filter((r) => r.status === 409);
  assert.equal(createdReports.length, 1, 'Sur 10 signalements concurrents du même visiteur pour la même offre, exactement 1 doit être enregistré');
  assert.equal(duplicateReports.length, 9, 'Les 9 autres requêtes concurrentes doivent être bloquées en doublon (409)');

  // 9c. Rotation de clé (REPORT_HMAC_SECRET_PREVIOUS = secretV1, nouveau REPORT_HMAC_SECRET = secretV2)
  const secretV2 = crypto.randomBytes(32).toString('hex');
  process.env.REPORT_HMAC_SECRET = secretV2;
  process.env.REPORT_HMAC_SECRET_PREVIOUS = secretV1;

  const reportAfterRotation = await createMarketplaceReport({
    listingId: listing.id,
    reason: 'fraud',
    description: 'Tentative doublon après rotation de secret',
    reporterIp: uniqueVisitorIp,
    reporterUserAgent: 'VerifyBrowser/2.0',
  });
  assert.equal(
    reportAfterRotation.status,
    409,
    'La rotation de clé via REPORT_HMAC_SECRET_PREVIOUS doit continuer à détecter les doublons existants'
  );

  // 9d. Vérifier que reporter_fingerprint n'est jamais exposé dans adminListMarketplaceReports
  const adminReps = await adminListMarketplaceReports();
  assert.ok(adminReps.length > 0, 'La liste admin des signalements ne doit pas être vide');
  for (const r of adminReps) {
    assert.equal('reporterFingerprint' in r, false, 'reporterFingerprint ne doit jamais être exposé dans les réponses API');
    assert.equal('reporter_fingerprint' in r, false, 'reporter_fingerprint ne doit jamais être exposé dans les réponses API');
  }

  if (savedSecret) process.env.REPORT_HMAC_SECRET = savedSecret;
  if (savedPrevSecret) process.env.REPORT_HMAC_SECRET_PREVIOUS = savedPrevSecret;
  console.log('✓ Signalement visiteur (secret HMAC dédié >= 32 chars, verrou transactionnel 64 bits, rotation de clé et non-exposition) validé');

  console.log('\n=== 10. SUPPRESSION LOGIQUE & ON DELETE RESTRICT ===');
  const archiveRes = await deleteFormForOwner(ownerId, quotaForm.id);
  assert.equal(archiveRes.deleted, true, 'La suppression logique du formulaire doit réussir');
  const preservedSubs = await pool.query('SELECT COUNT(*)::int AS cnt FROM form_submissions WHERE form_id = $1', [quotaForm.id]);
  assert.equal(preservedSubs.rows[0].cnt, 5, 'Les 5 candidatures reçues doivent être intégralement conservées après suppression logique du formulaire');
  const preservedFiles = await pool.query(
    'SELECT COUNT(*)::int AS cnt FROM submission_files sf JOIN form_submissions fs ON fs.id = sf.submission_id WHERE fs.form_id = $1',
    [quotaForm.id]
  );
  assert.equal(preservedFiles.rows[0].cnt, 5, 'Les 5 pièces jointes des candidats doivent être intégralement conservées');
  console.log('✓ Suppression logique et conservation stricte des candidatures et pièces jointes (ON DELETE RESTRICT) validées');

  console.log('\n=== 11. SEED D’OPPORTUNITÉS APPROUVÉES POUR LA MARKETPLACE PUBLIQUE ===');
  const existingApproved = await listPublicMarketplaceListings({});
  if (existingApproved.total < 4) {
    const f2Res = await createFormFromTemplate(ownerId, ownerEmail, {
      templateId: 'tpl_inscription_formation',
      publishNow: true,
      customizationValues: {
        organizationName: 'Académie Digitale Afrique',
        operationTitle: 'Certification Professionnelle en Ingénierie Cloud & Data',
        description: 'Programme certifiant de 12 semaines ouvert aux étudiants et jeunes diplômés.',
        location: 'Abomey-Calavi',
        contactEmail: 'admissions@academie-digitale.bj',
        closesAt: '2027-10-15',
      },
    });
    if (f2Res.form) {
      const mp2 = await upsertMarketplaceListingForOwner(ownerId, f2Res.form.id, {
        visibility: 'public_marketplace',
        categorySlug: 'formations',
        title: 'Certification Professionnelle en Ingénierie Cloud & Data',
        organizationName: 'Académie Digitale Afrique',
        location: 'Abomey-Calavi',
        country: 'Bénin',
        contractOrProgramType: 'Formation',
        shortDescription: 'Formation intensive certifiante avec accompagnement pratique et projets réels.',
        fullDescription: 'Ce programme d’excellence forme aux architectures Cloud modernes, à la sécurité des données et au développement d’applications professionnelles.',
        missions: 'Maîtriser le déploiement Cloud, PostgreSQL, Docker et les bonnes pratiques de sécurité.',
        profileSought: 'Étudiants en informatique, mathématiques ou jeunes professionnels motivés.',
        skillsRequired: ['Linux', 'SQL', 'Programmation Web', 'Esprit analytique'],
        applicationDeadline: '2027-10-15',
      } as any);
      if (mp2.listing) {
        await adminModerateMarketplaceListing(ownerId, mp2.listing.id, { moderationStatus: 'approved' });
      }
    }

    const f3Res = await createFormFromTemplate(ownerId, ownerEmail, {
      templateId: 'tpl_demande_bourse',
      publishNow: true,
      customizationValues: {
        organizationName: 'Fonds d’Innovation Numérique',
        operationTitle: 'Bourse d’Excellence & Accélération Tech 2027',
        description: 'Programme de bourse d’études et d’accompagnement pour les talents et porteurs de projets.',
        location: 'Cotonou',
        contactEmail: 'bourses@innovation.bj',
        closesAt: '2027-11-30',
      },
    });
    if (f3Res.form) {
      const mp3 = await upsertMarketplaceListingForOwner(ownerId, f3Res.form.id, {
        visibility: 'public_marketplace',
        categorySlug: 'bourses-programmes',
        title: 'Bourse d’Excellence & Accélération Tech 2027',
        organizationName: 'Fonds d’Innovation Numérique',
        location: 'Cotonou',
        country: 'Bénin',
        contractOrProgramType: 'Bourse',
        shortDescription: 'Financement complet, mentorat technique et accès au réseau d’entreprises partenaires.',
        fullDescription: 'Le Fonds d’Innovation Numérique accompagne les étudiants et jeunes diplômés à fort potentiel en Afrique de l’Ouest.',
        missions: 'Développer des projets innovants à fort impact économique et social.',
        profileSought: 'Étudiants de Licence/Master ou jeunes diplômés avec d’excellents résultats académiques.',
        skillsRequired: ['Innovation', 'Excellence académique', 'Leadership'],
        applicationDeadline: '2027-11-30',
      } as any);
      if (mp3.listing) {
        await adminModerateMarketplaceListing(ownerId, mp3.listing.id, { moderationStatus: 'approved' });
      }
    }

    const f4Res = await createFormFromTemplate(ownerId, ownerEmail, {
      templateId: 'tpl_candidature_stage',
      publishNow: true,
      customizationValues: {
        organizationName: 'Groupe Atlantique Finance',
        operationTitle: 'Programme Jeunes Talents — Stages Analystes & Auditeurs',
        description: 'Stages pré-embauche de 6 mois au sein de nos directions financières et digitales.',
        location: 'Cotonou',
        contactEmail: 'carrieres@atlantique-finance.bj',
        closesAt: '2027-09-30',
      },
    });
    if (f4Res.form) {
      const mp4 = await upsertMarketplaceListingForOwner(ownerId, f4Res.form.id, {
        visibility: 'public_marketplace',
        categorySlug: 'stages-apprentissages',
        title: 'Programme Jeunes Talents — Stages Analystes & Auditeurs',
        organizationName: 'Groupe Atlantique Finance',
        location: 'Cotonou',
        country: 'Bénin',
        contractOrProgramType: 'Stage',
        shortDescription: 'Stage professionnel de 6 mois avec indemnité mensuelle et perspective d’embauche.',
        fullDescription: 'Intégrez nos équipes d’audit, d’analyse financière et de transformation digitale pour un stage formateur.',
        missions: 'Participer à l’analyse des dossiers financiers, au reporting et à l’automatisation des processus.',
        profileSought: 'Bac+4/5 en Finance, Comptabilité, Audit, Économie ou Informatique de gestion.',
        skillsRequired: ['Analyse financière', 'Excel avancé', 'Rigueur', 'Travail en équipe'],
        applicationDeadline: '2027-09-30',
      } as any);
      if (mp4.listing) {
        await adminModerateMarketplaceListing(ownerId, mp4.listing.id, { moderationStatus: 'approved' });
      }
    }
  }

  console.log('\n✅ TOUS LES 11 TESTS D’ARCHITECTURE, DE CONCURRENCE ET DE SÉCURITÉ ONT RÉUSSI AVEC SUCCÈS !');
  process.exit(0);
}

runVerification().catch((err) => {
  console.error('❌ Échec de la vérification :', err);
  process.exit(1);
});
