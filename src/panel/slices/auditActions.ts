import {createAsyncThunk} from '@reduxjs/toolkit';
import {AuditEngine} from '../../audit/auditEngine';
import type {FullAuditResult, TestAuditResult} from '../../audit/types';
import type {RootState} from '../store';
import {
	addTestResult,
	completeAudit,
	setAuditError,
	setCurrentTest,
	startAudit,
	updateProgress
} from './audit';
import {selectInstructionsByTest} from './instructions';
import {selectAllCriteria, selectAllTests, selectAllThemes} from './reference';
import {setTestStatus} from './testStatuses';
import {autoToggleTest} from './tests';

/**
 * Lance un audit complet de tous les tests RGAA
 */
export const startFullAudit = createAsyncThunk<void, void, {state: RootState}>(
	'audit/startFullAudit',
	async (_, {dispatch, getState}) => {
		console.log("🚀 [AUDIT] Début de l'audit complet");

		const state = getState();
		const themes = selectAllThemes(state);
		const criteria = selectAllCriteria(state);
		const tests = selectAllTests(state);

		console.log('📚 [AUDIT] Thèmes trouvés:', Object.keys(themes));
		console.log('📋 [AUDIT] Critères trouvés:', Object.keys(criteria));
		console.log('🧪 [AUDIT] Tests trouvés:', Object.keys(tests));

		// Compter le nombre total de tests
		const totalTests = Object.keys(tests).length;
		console.log(`📊 [AUDIT] Nombre total de tests à auditer: ${totalTests}`);
		console.log('🔍 [DEBUG] Détail des tests chargés:', Object.keys(tests));
		console.log('🔍 [DEBUG] Version de référence:', state.reference?.version);
		
		// Compter les tests avec instructions et identifier les tests "Contrôle IA"
		let testsWithInstructions = 0;
		let testsWithoutInstructions = 0;
		let testsControleIA = 0;
		
		// Fonction pour vérifier si un test est "Contrôle IA"
		const isTestControleIA = (testId: string) => {
			// Utiliser la même logique que l'affichage : vérifier si le titre contient "pertinent"
			const test = tests[testId];
			if (!test) return false;
			
			// Vérifier si le titre contient "pertinent" (même logique que Criterion.tsx)
			const hasPertinentInTitle = test.title.toLowerCase().includes('pertinent');
			
			if (hasPertinentInTitle) {
				alert(`🤖 DÉTECTION IA: Test ${testId} détecté comme "Contrôle IA" (contient "pertinent"): "${test.title}"`);
				return true;
			}
			
			return false;
		};
		
		for (const test of Object.values(tests)) {
			if (isTestControleIA(test.id)) {
				testsControleIA++;
				continue; // Ne pas compter les tests "Contrôle IA" dans les autres catégories
			}
			
			const instructions = selectInstructionsByTest(state, test.id);
			if (instructions) {
				testsWithInstructions++;
			} else {
				testsWithoutInstructions++;
			}
		}
		console.log('🔍 [DEBUG] Tests avec instructions:', testsWithInstructions);
		console.log('🔍 [DEBUG] Tests sans instructions:', testsWithoutInstructions);
		console.log('🔍 [DEBUG] Tests Contrôle IA:', testsControleIA);
		
		if (testsControleIA > 0) {
			console.log('🤖 [DEBUG] Tests "Contrôle IA" détectés et exclus du calcul');
			alert(`🤖 DÉTECTION IA: ${testsControleIA} tests "Contrôle IA" détectés et exclus du calcul`);
		} else {
			console.log('⚠️ [DEBUG] Aucun test "Contrôle IA" détecté - vérifiez la détection');
			alert('⚠️ DÉTECTION IA: Aucun test "Contrôle IA" détecté - vérifiez la détection');
		}
		
		console.log("🔍 [DEBUG] ===== FIN DIAGNOSTIC AUDIT =====");
		dispatch(startAudit({total: totalTests}));

		const results: TestAuditResult[] = [];
		let currentTest = 0;

		try {
			// Parcourir tous les tests dans l'ordre (par ID pour respecter l'ordre RGAA)
			const sortedTests = Object.values(tests).sort((a, b) =>
				a.id.localeCompare(b.id)
			);

			console.log('🔍 [DEBUG] Tests triés:', sortedTests.map(t => t.id));

			for (const test of sortedTests) {
				currentTest++;
				console.log(
					`🔍 [AUDIT] Test ${currentTest}/${totalTests}: ${test.id} - ${test.title}`
				);

				// Récupérer le critère et le thème associés
				const criterion = criteria[test.criterionId];
				const theme = themes[criterion.themeId];

				console.log(
					`📋 [AUDIT] Critère associé: ${criterion.id} - ${criterion.title}`
				);
				console.log(`🎯 [AUDIT] Thème associé: ${theme.id} - ${theme.title}`);

				dispatch(setCurrentTest(test.id));
				dispatch(updateProgress(currentTest));

				// Vérifier si c'est un test "Contrôle IA" AVANT l'audit
				console.log(`🔍 [DEBUG IA] Vérification du test ${test.id}:`, {
					title: test.title,
					titleLower: test.title.toLowerCase()
				});
				
				if (isTestControleIA(test.id)) {
					console.log(`🤖 [AUDIT] Test ${test.id} identifié comme "Contrôle IA" - marqué comme NA`);
					
					// Créer un résultat NA pour les tests "Contrôle IA"
					const testResult: TestAuditResult = {
						testId: test.id,
						testTitle: test.title,
						criterionId: criterion.id,
						criterionTitle: criterion.title,
						themeId: theme.id,
						themeTitle: theme.title,
						results: [{
							testId: test.id,
							status: 'NA',
							message: 'Test "Contrôle IA" - exclu du calcul du pourcentage'
						}],
						overallStatus: 'NA'
					};
					
					results.push(testResult);
					dispatch(addTestResult(testResult));
					dispatch(autoToggleTest({id: test.id, toggle: true}));
					dispatch(setTestStatus({id: test.id, status: 'NA'}));
					continue; // Passer au test suivant
				}

				// Récupérer les instructions pour ce test
				const instructions = selectInstructionsByTest(state, test.id);
				console.log(
					`📖 [AUDIT] Instructions trouvées pour ${test.id}:`,
					instructions ? 'OUI' : 'NON'
				);

				if (instructions) {
					// Exécuter l'audit pour ce test DANS LE CONTEXTE DE LA PAGE
					console.log(`⚙️ [AUDIT] Lancement de l'audit pour ${test.id} dans le contexte de la page`);
					const testResult = await AuditEngine.auditTestInPageContext(
						test.id,
						test.title,
						criterion.id,
						criterion.title,
						theme.id,
						theme.title,
						instructions
					);

					console.log(
						`✅ [AUDIT] Audit terminé pour ${test.id} - Statut: ${testResult.overallStatus}`
					);
					results.push(testResult);
					dispatch(addTestResult(testResult));

					// Cocher automatiquement la checkbox du test audité
					dispatch(autoToggleTest({id: test.id, toggle: true}));

					// Définir le statut manuel basé sur le résultat d'audit
					let manualStatus: 'C' | 'NC' | 'NA' | 'NT';
					switch (testResult.overallStatus) {
						case 'OK':
							manualStatus = 'C';
							break;
						case 'FAIL':
							manualStatus = 'NC';
							break;
						case 'NA':
							manualStatus = 'NA';
							break;
						default:
							manualStatus = 'NC';
					}
					dispatch(setTestStatus({id: test.id, status: manualStatus}));
				} else {
					console.log(
						`⚠️ [AUDIT] Pas d'instructions pour ${test.id} - Test marqué comme N/A`
					);
					
					// Créer un résultat N/A pour les tests sans instructions
					const testResult: TestAuditResult = {
						testId: test.id,
						testTitle: test.title,
						criterionId: criterion.id,
						criterionTitle: criterion.title,
						themeId: theme.id,
						themeTitle: theme.title,
						results: [{
							testId: test.id,
							status: 'NA',
							message: 'Aucune instruction automatisable trouvée'
						}],
						overallStatus: 'NA'
					};
					
					results.push(testResult);
					dispatch(addTestResult(testResult));
					dispatch(autoToggleTest({id: test.id, toggle: true}));
					dispatch(setTestStatus({id: test.id, status: 'NA'}));
				}

				// Petite pause pour éviter de bloquer l'interface
				await new Promise((resolve) => setTimeout(resolve, 10));
			}

			console.log(`🔍 [DEBUG] BOUCLE TERMINÉE: ${currentTest}/${totalTests} tests traités`);

			// Créer le résultat final
			const summary = {
				total: results.length,
				ok: results.filter((r) => r.overallStatus === 'OK').length,
				fail: results.filter((r) => r.overallStatus === 'FAIL').length,
				na: results.filter((r) => r.overallStatus === 'NA').length
			};

			console.log('📈 [AUDIT] Résumé final:', summary);

			const fullResult: FullAuditResult = {
				version: state.reference.version,
				timestamp: new Date(),
				url: window.location.href,
				results,
				summary
			};

			console.log('🎉 [AUDIT] Audit complet terminé avec succès');
			dispatch(completeAudit(fullResult));
		} catch (error) {
			console.error("❌ [AUDIT] Erreur lors de l'audit complet:", error);
			const errorMessage =
				error instanceof Error
					? error.message
					: "Erreur inconnue lors de l'audit";
			dispatch(setAuditError(errorMessage));
		}
	}
);

/**
 * Exporte les résultats d'audit au format CSV
 */
export const exportAuditResults = createAsyncThunk<
	void,
	void,
	{state: RootState}
>('audit/exportAuditResults', async (_, {getState}) => {
	const state = getState();
	const auditResult = state.audit.lastAuditResult;
	const themes = selectAllThemes(state);
	const criteria = selectAllCriteria(state);

	if (!auditResult) {
		throw new Error("Aucun résultat d'audit à exporter");
	}

	// Créer le contenu CSV avec le nouveau format
	const csvHeaders =
		'Thème;Critère;Sous critère;Libellé du sous critère;Statut\n';
	const csvRows = auditResult.results
		.map((result) => {
			// Récupérer les informations complètes
			const theme = themes[result.themeId];
			const criterion = criteria[result.criterionId];

			// Nettoyer les titres (supprimer les balises HTML)
			const cleanThemeTitle =
				theme?.title?.replace(/<[^>]*>/g, '').trim() || result.themeTitle;
			const cleanCriterionTitle =
				criterion?.title?.replace(/<[^>]*>/g, '').trim() ||
				result.criterionTitle;
			const cleanTestTitle =
				result.testTitle?.replace(/<[^>]*>/g, '').trim() || result.testTitle;

			// Déterminer le statut en français
			let statusText = '';
			switch (result.overallStatus) {
				case 'OK':
					statusText = 'Conforme';
					break;
				case 'FAIL':
					statusText = 'Non conforme';
					break;
				case 'NA':
					statusText = 'Non applicable';
					break;
				default:
					statusText = result.overallStatus;
			}

			return `"${cleanThemeTitle}";"${result.criterionId}";"${result.testId}";"${cleanTestTitle}";"${statusText}"`;
		})
		.join('\n');

	const csvContent = csvHeaders + csvRows;

	// Créer et télécharger le fichier
	const blob = new Blob([csvContent], {type: 'text/csv;charset=utf-8;'});
	const link = document.createElement('a');
	const url = URL.createObjectURL(blob);

	link.setAttribute('href', url);
	link.setAttribute(
		'download',
		`audit-rgaa-${new Date().toISOString().split('T')[0]}.csv`
	);
	link.style.visibility = 'hidden';

	document.body.appendChild(link);
	link.click();
	document.body.removeChild(link);

	URL.revokeObjectURL(url);
});
