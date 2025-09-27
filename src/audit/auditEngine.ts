import {InstructionParser} from './instructionParser';
import type {AuditInstruction, AuditResult, TestAuditResult} from './types';
import browser from 'webextension-polyfill';

/**
 * Moteur d'audit automatique pour les tests RGAA
 */
export const AuditEngine = {
	/**
	 * Exécute l'audit pour un test donné
	 */
	async auditTest(
		testId: string,
		testTitle: string,
		criterionId: string,
		criterionTitle: string,
		themeId: string,
		themeTitle: string,
		instructionsHtml: string
	): Promise<TestAuditResult> {
		// console.log(`🔍 [AUDIT] Début de l'audit du test ${testId}`, {
		// 	testTitle,
		// 	criterionId,
		// 	criterionTitle,
		// 	themeId,
		// 	themeTitle
		// });

		const instructions = InstructionParser.parseInstructions(instructionsHtml);
		// console.log(
		// 	`📋 [AUDIT] Instructions parsées pour ${testId}:`,
		// 	instructions
		// );

		const results: AuditResult[] = [];

		// Si aucune instruction automatisable, marquer comme N/A
		if (instructions.length === 0) {
			console.log(`⚠️ [AUDIT] Aucune instruction automatisable pour ${testId}`);
			return {
				testId,
				testTitle,
				criterionId,
				criterionTitle,
				themeId,
				themeTitle,
				results: [
					{
						testId,
						status: 'NA',
						message: 'Aucune instruction automatisable trouvée'
					}
				],
				overallStatus: 'NA'
			};
		}

		// Exécuter chaque instruction
		for (let i = 0; i < instructions.length; i++) {
			const instruction = instructions[i];
			console.log(
				`⚙️ [AUDIT] Exécution instruction ${i + 1}/${instructions.length} pour ${testId}:`,
				instruction
			);

			const result = await AuditEngine.executeInstruction(
				testId,
				instruction,
				testTitle
			);
			console.log(
				`📊 [AUDIT] Résultat instruction ${i + 1} pour ${testId}:`,
				result
			);

			results.push(result);
		}

		// Déterminer le statut global
		const overallStatus = AuditEngine.determineOverallStatus(results);
		console.log(
			`✅ [AUDIT] Audit terminé pour ${testId} - Statut global: ${overallStatus}`
		);

		return {
			testId,
			testTitle,
			criterionId,
			criterionTitle,
			themeId,
			themeTitle,
			results,
			overallStatus
		};
	},

	/**
	 * Exécute l'audit dans le contexte de la page web
	 */
	async auditTestInPageContext(
		testId: string,
		testTitle: string,
		criterionId: string,
		criterionTitle: string,
		themeId: string,
		themeTitle: string,
		instructionsHtml: string
	): Promise<TestAuditResult> {
		console.log(`🌐 [AUDIT] Exécution de l'audit ${testId} dans le contexte de la page web`);

		try {
			// Récupérer l'onglet actuel
			const tabs = await browser.tabs.query({active: true, currentWindow: true});
			const currentTab = tabs[0];
			
			if (!currentTab?.id) {
				throw new Error('Aucun onglet actif trouvé');
			}

			// Exécuter l'audit dans le contexte de la page
			const results = await browser.scripting.executeScript({
				target: {tabId: currentTab.id},
				world: 'MAIN',
				func: (testId, testTitle, criterionId, criterionTitle, themeId, themeTitle, instructionsHtml) => {
					// Fonction d'audit qui s'exécute dans le contexte de la page
					const auditInPage = (testId, testTitle, instructionsHtml) => {
						
						// Parser les instructions (version simplifiée pour le contexte de la page)
						const instructions = parseInstructionsInPage(instructionsHtml);
						
						if (instructions.length === 0) {
							return {
								testId,
								testTitle,
								criterionId,
								criterionTitle,
								themeId,
								themeTitle,
								results: [{
									testId,
									status: 'NA',
									message: 'Aucune instruction automatisable trouvée'
								}],
								overallStatus: 'NA'
							};
						}

						const results = [];
						for (const instruction of instructions) {
							const result = executeInstructionInPage(testId, instruction, testTitle);
							results.push(result);
						}

						const overallStatus = determineOverallStatusInPage(results);
						
						return {
							testId,
							testTitle,
							criterionId,
							criterionTitle,
							themeId,
							themeTitle,
							results,
							overallStatus
						};
					};

					// Fonctions utilitaires pour le contexte de la page
					const parseInstructionsInPage = (html) => {
						const instructions = [];
						const olRegex = /<ol[^>]*>(.*?)<\/ol>/gs;
						const liRegex = /<li[^>]*>(.*?)<\/li>/gs;
						
						const olMatch = html.match(olRegex);
						if (!olMatch) return instructions;
						
						const olContent = olMatch[0];
						let stepNumber = 1;
						let liMatch = liRegex.exec(olContent);
						
						while (liMatch !== null) {
							const stepText = liMatch[1].replace(/<[^>]*>/g, '').trim();
							const selector = extractSelectorFromText(stepText);
							
							if (selector) {
								instructions.push({
									step: stepNumber,
									text: stepText,
									selector,
									checkType: determineCheckType(stepText)
								});
							}
							stepNumber++;
							liMatch = liRegex.exec(olContent);
						}
						
						return instructions;
					};

					const extractSelectorFromText = (text) => {
						// Extraire les sélecteurs CSS du texte
						const selectorRegex = /(img|a|h[1-6]|button|input|textarea|select|label|table|th|td|ul|ol|li|div|span|p|article|section|header|footer|nav|main|aside|figure|figcaption|blockquote|cite|code|pre|strong|em|b|i|u|mark|small|sub|sup|del|ins|s|strike|u|abbr|acronym|address|bdo|big|center|dir|fieldset|form|isindex|menu|noframes|noscript|samp|tt|var|xmp)\b/gi;
						const matches = text.match(selectorRegex);
						return matches ? matches[0] : null;
					};

					const determineCheckType = (text) => {
						const lowerText = text.toLowerCase();
						if (lowerText.includes('présent') || lowerText.includes('existe')) return 'presence';
						if (lowerText.includes('attribut') || lowerText.includes('alt') || lowerText.includes('title')) return 'attribute';
						if (lowerText.includes('contenu') || lowerText.includes('texte')) return 'content';
						return 'presence';
					};

					const executeInstructionInPage = (testId, instruction, testTitle) => {
						
						const elements = document.querySelectorAll(instruction.selector);
						
						if (elements.length === 0) {
							return {
								testId,
								status: 'NA',
								message: `Aucun élément ${instruction.selector} trouvé sur la page`
							};
						}

						let hasIssues = false;
						const details = [];

						for (const element of elements) {
							if (instruction.checkType === 'presence') {
								details.push(`✅ ${element.tagName.toLowerCase()}: présent`);
							} else if (instruction.checkType === 'attribute') {
								const hasAlt = element.hasAttribute('alt');
								const hasTitle = element.hasAttribute('title');
								if (!hasAlt && !hasTitle) {
									hasIssues = true;
									details.push(`❌ ${element.tagName.toLowerCase()}: manque alt ou title`);
								} else {
									details.push(`✅ ${element.tagName.toLowerCase()}: attributs OK`);
								}
							} else if (instruction.checkType === 'content') {
								const textContent = element.textContent?.trim() || '';
								if (textContent === '') {
									hasIssues = true;
									details.push(`❌ ${element.tagName.toLowerCase()}: contenu vide`);
								} else {
									details.push(`✅ ${element.tagName.toLowerCase()}: contenu présent`);
								}
							}
						}

						return {
							testId,
							status: hasIssues ? 'FAIL' : 'OK',
							message: `${testId}: ${hasIssues ? 'Échec' : 'Succès'} - ${elements.length} élément(s) analysé(s)`,
							details: details.join('\n')
						};
					};

					const determineOverallStatusInPage = (results) => {
						const hasFail = results.some(r => r.status === 'FAIL');
						const hasOK = results.some(r => r.status === 'OK');
						
						if (hasFail) return 'FAIL';
						if (hasOK) return 'OK';
						return 'NA';
					};

					return auditInPage(testId, testTitle, instructionsHtml);
				},
				args: [testId, testTitle, criterionId, criterionTitle, themeId, themeTitle, instructionsHtml]
			});

			const result = results[0]?.result;
			if (!result) {
				throw new Error('Aucun résultat retourné par l\'audit de la page');
			}

			console.log(`✅ [AUDIT] Audit ${testId} terminé dans le contexte de la page`);
			return result;

		} catch (error) {
			console.error(`❌ [AUDIT] Erreur lors de l'audit ${testId} dans le contexte de la page:`, error);
			return {
				testId,
				testTitle,
				criterionId,
				criterionTitle,
				themeId,
				themeTitle,
				results: [{
					testId,
					status: 'FAIL',
					message: `Erreur lors de l'audit: ${error.message}`
				}],
				overallStatus: 'FAIL'
			};
		}
	},

	/**
	 * Exécute une instruction d'audit
	 */
	async executeInstruction(
		testId: string,
		instruction: AuditInstruction,
		testTitle: string
	): Promise<AuditResult> {
		console.log(
			`🔧 [AUDIT] Exécution instruction pour ${testId} - Type: ${instruction.checkType}`,
			instruction
		);

		try {
			let result: AuditResult;

			switch (instruction.checkType) {
				case 'presence':
					console.log(`🔍 [AUDIT] Vérification présence pour ${testId}`);
					result = AuditEngine.checkPresence(testId, instruction, testTitle);
					break;
				case 'attribute':
					console.log(`🏷️ [AUDIT] Vérification attributs pour ${testId}`);
					result = AuditEngine.checkAttributes(testId, instruction, testTitle);
					break;
				case 'content':
					console.log(`📝 [AUDIT] Vérification contenu pour ${testId}`);
					result = AuditEngine.checkContent(testId, instruction, testTitle);
					break;
				case 'structure':
					console.log(`🏗️ [AUDIT] Vérification structure pour ${testId}`);
					result = AuditEngine.checkStructure(testId, instruction, testTitle);
					break;
				default:
					console.log(
						`⚠️ [AUDIT] Type de vérification non supporté pour ${testId}: ${instruction.checkType}`
					);
					result = {
						testId,
						status: 'NA',
						message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Vérification manuelle requise`
					};
			}

			console.log(`✅ [AUDIT] Instruction terminée pour ${testId}:`, result);
			return result;
		} catch (error) {
			console.error(
				`❌ [AUDIT] Erreur lors de l'exécution pour ${testId}:`,
				error
			);
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Erreur lors de l'exécution: ${error instanceof Error ? error.message : 'Erreur inconnue'}`
			};
		}
	},

	/**
	 * Extrait le contexte du test à partir du titre
	 */
	getTestContext(testTitle: string): string {
		// Supprimer les balises HTML et extraire le texte principal
		const cleanTitle = testTitle.replace(/<[^>]*>/g, '').trim();

		// Extraire la partie principale (avant le point d'interrogation)
		const mainPart = cleanTitle.split('?')[0];

		// Limiter à 100 caractères pour éviter des messages trop longs
		return mainPart.length > 100
			? `${mainPart.substring(0, 100)}...`
			: mainPart;
	},

	/**
	 * Vérifie la présence d'éléments
	 */
	checkPresence(
		testId: string,
		instruction: AuditInstruction,
		testTitle: string
	): AuditResult {
		if (!instruction.selector) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Impossible de déterminer les éléments à vérifier`
			};
		}

		const elements = document.querySelectorAll(instruction.selector);

		if (elements.length === 0) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Aucun élément HTML correspondant trouvé sur la page`,
				details: `Recherche: ${instruction.selector}`
			};
		}

		const elementTypes = Array.from(
			new Set(Array.from(elements).map((el) => el.tagName.toLowerCase()))
		);

		return {
			testId,
			status: 'OK',
			message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - ✅ ${elements.length} élément(s) trouvé(s)`,
			details: `Types d'éléments: ${elementTypes.join(', ')} | Sélecteur: ${instruction.selector}`
		};
	},

	/**
	 * Vérifie les attributs des éléments
	 */
	checkAttributes(
		testId: string,
		instruction: AuditInstruction,
		testTitle: string
	): AuditResult {
		if (!instruction.selector) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Impossible de déterminer les éléments à vérifier`
			};
		}

		const elements = document.querySelectorAll(instruction.selector);

		if (elements.length === 0) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Aucun élément HTML correspondant trouvé sur la page`,
				details: `Recherche: ${instruction.selector}`
			};
		}

		const results: string[] = [];
		let hasFailures = false;
		let totalElements = 0;
		let elementsWithIssues = 0;

		for (const element of elements) {
			totalElements++;
			const elementResults: string[] = [];
			let elementHasIssues = false;

			for (const attribute of instruction.attributes || []) {
				const value = element.getAttribute(attribute);

				if (value === null) {
					elementResults.push(`❌ ${attribute} manquant`);
					hasFailures = true;
					elementHasIssues = true;
				} else if (value.trim() === '') {
					elementResults.push(`⚠️ ${attribute} vide`);
					hasFailures = true;
					elementHasIssues = true;
				} else {
					elementResults.push(`✅ ${attribute} présent`);
				}
			}

			if (elementHasIssues) {
				elementsWithIssues++;
				results.push(
					`❌ ${element.tagName.toLowerCase()}: ${elementResults.join(', ')}`
				);
			} else {
				results.push(
					`✅ ${element.tagName.toLowerCase()}: ${elementResults.join(', ')}`
				);
			}
		}

		const summary = hasFailures
			? `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - ❌ ${elementsWithIssues}/${totalElements} élément(s) avec problème(s)`
			: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - ✅ ${totalElements} élément(s) conforme(s)`;

		return {
			testId,
			status: hasFailures ? 'FAIL' : 'OK',
			message: summary,
			details: results.join('\n')
		};
	},

	/**
	 * Vérifie le contenu des éléments
	 */
	checkContent(
		testId: string,
		instruction: AuditInstruction,
		testTitle: string
	): AuditResult {
		if (!instruction.selector) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Impossible de déterminer les éléments à vérifier`
			};
		}

		const elements = document.querySelectorAll(instruction.selector);

		if (elements.length === 0) {
			return {
				testId,
				status: 'NA',
				message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Aucun élément HTML correspondant trouvé sur la page`,
				details: `Recherche: ${instruction.selector}`
			};
		}

		const results: string[] = [];
		let hasEmptyContent = false;
		let totalElements = 0;
		let elementsWithIssues = 0;

		for (const element of elements) {
			totalElements++;
			const textContent = element.textContent?.trim() || '';
			const innerHTML = element.innerHTML.trim();

			if (textContent === '' && innerHTML === '') {
				elementsWithIssues++;
				results.push(`❌ ${element.tagName.toLowerCase()}: contenu vide`);
				hasEmptyContent = true;
			} else {
				results.push(`✅ ${element.tagName.toLowerCase()}: contenu présent`);
			}
		}

		const summary = hasEmptyContent
			? `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - ❌ ${elementsWithIssues}/${totalElements} élément(s) avec contenu vide`
			: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - ✅ ${totalElements} élément(s) avec contenu valide`;

		return {
			testId,
			status: hasEmptyContent ? 'FAIL' : 'OK',
			message: summary,
			details: results.join('\n')
		};
	},

	/**
	 * Vérifie la structure des éléments
	 */
	checkStructure(
		testId: string,
		instruction: AuditInstruction,
		testTitle: string
	): AuditResult {
		// Pour les vérifications de structure, on peut implémenter des règles spécifiques
		// Par exemple, vérifier la hiérarchie des titres, la présence de landmarks, etc.

		if (
			instruction.text.toLowerCase().includes('hiérarchie') ||
			instruction.text.toLowerCase().includes('titre')
		) {
			return AuditEngine.checkHeadingHierarchy(testId, testTitle);
		}

		return {
			testId,
			status: 'NA',
			message: `Test ${testId}: ${AuditEngine.getTestContext(testTitle)} - Vérification de structure non implémentée`
		};
	},

	/**
	 * Vérifie la hiérarchie des titres
	 */
	checkHeadingHierarchy(testId: string, testTitle: string): AuditResult {
		const headings = document.querySelectorAll('h1, h2, h3, h4, h5, h6');
		const headingLevels: number[] = [];

		for (const heading of headings) {
			const level = Number.parseInt(heading.tagName.charAt(1));
			headingLevels.push(level);
		}

		// Vérifier qu'il y a au moins un h1
		const hasH1 = headingLevels.includes(1);

		// Vérifier la progression logique
		let hasHierarchyIssue = false;
		let previousLevel = 0;

		for (const level of headingLevels) {
			if (level > previousLevel + 1) {
				hasHierarchyIssue = true;
				break;
			}
			previousLevel = level;
		}

		const issues: string[] = [];
		if (!hasH1) issues.push('Aucun titre h1 trouvé');
		if (hasHierarchyIssue) issues.push('Problème de hiérarchie des titres');

		return {
			testId,
			status: issues.length > 0 ? 'FAIL' : 'OK',
			message:
				issues.length > 0
					? issues.join(', ')
					: 'Hiérarchie des titres correcte',
			details: `${headingLevels.length} titre(s) trouvé(s): ${headingLevels.join(', ')}`
		};
	},

	/**
	 * Détermine le statut global basé sur les résultats individuels
	 */
	determineOverallStatus(results: AuditResult[]): 'OK' | 'FAIL' | 'NA' {
		if (results.length === 0) return 'NA';

		const hasFail = results.some((r) => r.status === 'FAIL');
		const hasOK = results.some((r) => r.status === 'OK');

		if (hasFail) return 'FAIL';
		if (hasOK) return 'OK';
		return 'NA';
	}
};
