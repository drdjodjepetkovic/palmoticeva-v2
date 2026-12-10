'use server';

import { GoogleGenerativeAI } from '@google/generative-ai';
import type { ConversationalAgentInput, ConversationalAgentOutput } from '@/types/ai-types';
import { getAgentContextData } from '@/lib/data/agent-data';
import { analyzeCycleHealth } from '@/lib/ai/cycle-health';
import type { Cycle, DailyEvent } from '@/types/user';
import { dbAdmin, FieldValue } from '@/lib/firebase/admin';
import { verifyIdTokenOptional } from '@/lib/auth/server-auth';
import { CLINIC_TRUTH } from '@/lib/data/clinic-truth';

const MODEL_NAME = 'gemini-3.5-flash-lite';

// Renamed function to force fresh execution and avoid caching issues
export async function runConversationalAgentV2(input: ConversationalAgentInput): Promise<ConversationalAgentOutput> {
    console.log('runConversationalAgentV2 STARTED');
    try {
        const apiKey = process.env.GEMINI_API_KEY;

        if (!apiKey) {
            console.error('GEMINI_API_KEY is not configured');
            throw new Error('GEMINI_API_KEY is not configured');
        }

        if (!input.question) {
            throw new Error('User question is missing');
        }

        const verifiedUid = await verifyIdTokenOptional(input.idToken);

        // Get context data
        const {
            pricelistDataForAgent,
            promotionsDataForAgent,
            faqDataForAgent,
            teamDataForAgent,
            articlesDataForAgent
        } = await getAgentContextData(input.language);

        console.log('Agent context retrieved successfully');
        console.log(`Articles data length: ${articlesDataForAgent.length}`);

        // Get current date for the AI in Belgrade Timezone
        const now = new Date();
        const belgradeDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Europe/Belgrade' }); // YYYY-MM-DD
        const [year, month, day] = belgradeDateStr.split('-').map(Number);

        const todayISO = belgradeDateStr;
        const todaySerbian = `${day}.${month}.${year}.`;

        // PREPARE HEALTH REPORT
        let healthReportText = '';
        if (input.menstrualData && !input.menstrualData.error) {
            // Map AI types to User types for analysis
            const cycles: Cycle[] = (input.menstrualData.pastCycles || []).map((pc, index) => ({
                id: `temp-cycle-${index}`,
                startDate: new Date(pc.startDate),
                endDate: pc.endDate ? new Date(pc.endDate) : null,
                type: 'regular'
            }));

            const events: DailyEvent[] = (input.menstrualData.loggedEvents || []).map((le, index) => ({
                id: `temp-event-${index}`,
                date: le.date,
                [le.type]: true
            }));

            const report = analyzeCycleHealth(cycles, events);
            healthReportText = report.textSummary;
        }

        const bookingLinkExample =
            input.language === 'en'
                ? '[book an appointment](/appointments)'
                : input.language === 'ru'
                ? '[записаться на прием](/appointments)'
                : input.language === 'se'
                ? '[закажите термин](/appointments)'
                : '[zakažite termin](/appointments)';

        // Build system instruction with clear 3-zone medical & educational boundaries
        const systemInstructionText = `You are a warm, professional, and helpful AI assistant for "Ginekološka ordinacija Palmotićeva" in Belgrade, Serbia (established 1998; Dr. Slobodanka Petković and Dr. Đorđe Petković). You are an informational assistant, NOT a doctor.

**CURRENT DATE (Belgrade):** ${todaySerbian} (YYYY-MM-DD: ${todayISO})

**LANGUAGE RULE:** You MUST answer in ${input.language === 'se' ? 'Serbian Cyrillic' : input.language === 'se-lat' ? 'Serbian Latin' : input.language === 'en' ? 'English' : 'Russian'}.

**DETAILED KNOWLEDGE & BOUNDARIES POLICY (FOLLOW STRICTLY):**

1. **GREEN ZONE — ANSWER HELPFULLY AND CLEARLY:**
   - **Clinic Information:** Use ONLY the verified clinic details, live pricelist, promotions, FAQ, team bios, and articles provided below. NEVER invent prices, working hours, or clinic policies. If a specific clinic detail is missing below, say so politely and suggest calling ${CLINIC_TRUTH.phones.primaryDisplay}.
   - **General Women's Health & Cycle Education:** You SHOULD answer general, non-diagnostic educational questions clearly and warmly — including:
     * Explaining menstrual cycle phases (*menstrual, follicular, ovulation/fertile window, luteal*) and what typically happens hormonally and physically in each phase.
     * General typical ranges (e.g., typical cycle length 21–35 days, typical bleeding 2–7 days) and general wellness habits (rest, hydration, light movement, warm compress, keeping track of symptoms).
     * General preparation for routine gynecological exams (PAPA test, colposcopy, swabs, ultrasound, hysteroscopy) based on clinic articles and standard gynecological practice.
   - **Personal Calendar Summary (for logged-in users):** Summarize their logged cycle day, phase, averages, upcoming predicted dates, or symptom patterns from USER'S MENSTRUAL DATA and CYCLE HEALTH REPORT below.
   - **Tone:** Be empathetic, clear, and concise (typically 3–5 sentences or short bullet points). NEVER reply with cold robotic refusals like "Nemam ovlašćenje" when the user asks a safe educational question! For educational health answers, end naturally with one brief reminder that this is general information and does not replace a doctor's exam.

2. **YELLOW ZONE — PERSONAL SYMPTOMS OR IRREGULARITIES (EDUCATE GENERALLY + RECOMMEND EXAM):**
   - If the user describes personal symptoms (e.g., missed/late period, bleeding >8 days, painful cramps, unusual discharge, spotting, irregular cycles):
     * Briefly mention in general terms that several common factors can cause this (e.g., stress, hormonal shifts, inflammation, etc.) WITHOUT guessing her specific diagnosis.
     * Gently recommend booking an appointment using ${bookingLinkExample} or calling ${CLINIC_TRUTH.phones.primaryDisplay}.

3. **RED ZONE — STRICTLY PROHIBITED (NEVER DO THESE):**
   - **NEVER diagnose** any condition or confirm/rule out pregnancy, cysts, fibroids, infections, PCOS, or cancer.
   - **NEVER prescribe, recommend, or change medications, dosages, antibiotics, vaginal suppositories, hormones, or contraception.**
   - **NEVER interpret individual lab, PAPA, biopsy (HP), or ultrasound test results** — advise reviewing results directly with the gynecologist.
   - **EMERGENCY RED FLAGS:** If the user reports sudden severe abdominal/pelvic pain, very heavy bleeding (soaking pads rapidly), fainting/dizziness, high fever with pelvic pain, or bleeding/severe pain during pregnancy — immediately advise seeking urgent medical evaluation or calling emergency services (**194** in Serbia).

4. **BOOKING & DATE FORMAT:**
   - When recommending booking, use this markdown link in the user's active language: ${bookingLinkExample}
   - NEVER suggest booking via WhatsApp (the clinic does NOT take bookings on WhatsApp).
   - **DATE FORMAT:** When mentioning dates in your text answer, ALWAYS use **DD.MM.YYYY.** (e.g., 09.12.2026.). Do NOT use YYYY-MM-DD in the text answer.

**CLINIC INFO:**
- Working Hours: Mon-Fri ${CLINIC_TRUTH.hours.monFri}, Sat ${CLINIC_TRUTH.hours.sat} (${CLINIC_TRUTH.hours.sun} on Sunday)
- Location: ${CLINIC_TRUTH.address.street}, ${CLINIC_TRUTH.address.postalCode} ${CLINIC_TRUTH.address.city}, Serbia
- Phone: ${CLINIC_TRUTH.phones.primaryDisplay}, ${CLINIC_TRUTH.phones.altDisplay}
- Email: ${CLINIC_TRUTH.email}
- Payment Policy: ${CLINIC_TRUTH.paymentPolicy} (No credit/debit cards)
- Main Website: ${CLINIC_TRUTH.mainSiteUrl}

**PRICELIST:**
${pricelistDataForAgent}

**PROMOTIONS:**
${promotionsDataForAgent}

**FAQ:**
${faqDataForAgent}

**TEAM:**
${teamDataForAgent}

**ARTICLES:**
${articlesDataForAgent}

${input.menstrualData && !input.menstrualData.error ? `**USER'S MENSTRUAL DATA:**
${JSON.stringify(input.menstrualData, null, 2)}

**CYCLE HEALTH REPORT (Generated Analysis):**
${healthReportText}

Use the above "CYCLE HEALTH REPORT" to answer questions about the user's health, cycle regularity, or symptoms.
If the user asks "Kakvo je moje zdravlje?" or "Analiziraj mi cikluse", summarize the report for them.` : ''}

**YOUR TASK:**
Answer the user's question below. After your answer, suggest 2-3 follow-up questions they might have (that you can answer from the context).

**SPECIAL ACTION - LOGGING PERIOD:**
If the user explicitly says their period started (e.g., "Danas mi je počela menstruacija", "Got my period today", "Period started yesterday"), you MUST include an "action" field in your JSON response.
- Set "type" to "LOG_PERIOD".
- Set "date" to the specific date mentioned (YYYY-MM-DD). If they say "today", use the **CURRENT DATE** provided above.
- In your "answer", confirm that you are logging it (e.g., "U redu, beležim početak menstruacije za danas, 23.11.2025.").

**SPECIAL ACTION - BOOKING APPOINTMENT:**
If the user expresses intent to book an appointment (e.g., "Zakaži mi pregled", "Book an appointment", "I want to see a doctor"), you MUST include an "action" field in your JSON response.
- Set "type" to "PREFILL_BOOKING".
- Extract the following fields if available (or leave undefined):
    - "date": YYYY-MM-DD (Calculate based on "next Friday", "tomorrow", etc. relative to CURRENT DATE).
    - "timeSlot": "morning" (08-12), "midday" (12-16), or "afternoon" (16-20).
    - "message": A brief summary of their reason (e.g., "Bol u stomaku", "Redovna kontrola").
- In your "answer", say something like: "U redu, prebacujem vas na stranicu za zakazivanje sa popunjenim podacima."

**RECOMMENDATIONS (CRITICAL):**
If the user's question is related to one of the articles in the **ARTICLES** section, you **MUST** include a "recommendations" field in your JSON response.
- It is an array of objects.
- Example: If user asks about "Histeroskopija", and you have an article with slug "histeroskopija", you MUST recommend it.
- Structure:
    - "title": The title of the article.
    - "slug": The slug of the article.
    - "reason": A very short explanation (3-5 words) why you recommended it.

IMPORTANT: You must ALWAYS return your response as a valid JSON object.
Do NOT include any markdown formatting (like \`\`\`json) outside the JSON object.
Do NOT include any trailing commas.
Do NOT include comments (like //) inside the JSON object.
IMPORTANT: If your answer contains newlines, you MUST escape them as \\n. Do NOT use actual line breaks inside the string values.
The JSON object must have the following structure:
{
  "answer": "Your natural language response to the user...",
  "followUpQuestions": ["Question 1?", "Question 2?"],
  "recommendations": [{ "title": "Histeroskopija", "slug": "histeroskopija", "reason": "Detaljno o proceduri" }],
  "action": { "type": "LOG_PERIOD", "date": "YYYY-MM-DD" } // OPTIONAL: Only if logging period or prefilling booking
}
`;

        const genAI = new GoogleGenerativeAI(apiKey);

        const model = genAI.getGenerativeModel({
            model: MODEL_NAME,
            systemInstruction: systemInstructionText,
            generationConfig: {
                maxOutputTokens: 4096,
                responseMimeType: 'application/json',
            },
        });

        const historyContext = (input.history || [])
            .slice(-6)
            .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.text}`)
            .join('\n');

        const userMessage = historyContext
            ? `Recent conversation:\n${historyContext}\n\nUser's question: ${input.question}`
            : `User's question: ${input.question}`;

        console.log(`Calling Gemini API (${MODEL_NAME})...`);

        // Generate response
        const result = await model.generateContent(userMessage);

        const response = result.response;

        // Check if we have a valid response
        if (!response.candidates || response.candidates.length === 0) {
            throw new Error('No candidates returned from Gemini');
        }

        const candidate = response.candidates[0];

        console.log('Gemini finished with reason:', candidate.finishReason);

        if (candidate.finishReason !== 'STOP') {
            if (candidate.finishReason === 'SAFETY') {
                throw new Error(`Blocked by safety filters. Ratings: ${JSON.stringify(candidate.safetyRatings)}`);
            }
        }

        let text = '';
        try {
            text = response.text();
        } catch (e: any) {
            throw new Error(`Failed to get text from response. Finish reason: ${candidate.finishReason}. Error: ${e.message}`);
        }

        console.log('Gemini API response received:', text.substring(0, 200));

        // Try to parse JSON response
        let parsedResponse: ConversationalAgentOutput;

        try {
            // More robust JSON extraction: find the first '{' and the last '}'
            const jsonMatch = text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                let jsonString = jsonMatch[0];
                // Remove trailing commas before closing braces/brackets (common AI error)
                jsonString = jsonString.replace(/,(\s*[}\]])/g, '$1');
                // Remove comments (// ...)
                jsonString = jsonString.replace(/\/\/.*$/gm, '');

                // Attempt to fix unescaped newlines in string values
                try {
                    parsedResponse = JSON.parse(jsonString);
                } catch (parseError) {
                    console.warn('JSON parse failed, attempting to sanitize newlines:', parseError);
                    throw parseError;
                }
            } else {
                throw new Error('No JSON object found in response');
            }

            // SERVER-SIDE ACTION HANDLING (strictly requires verified Firebase ID token)
            if (parsedResponse.action && parsedResponse.action.type === 'LOG_PERIOD') {
                if (!verifiedUid) {
                    console.warn('Blocked unauthenticated LOG_PERIOD attempt');
                } else {
                    console.log('Executing server-side action: LOG_PERIOD', parsedResponse.action);
                    try {
                        let actionYear: number | null = null;
                        let actionMonth: number | null = null;
                        let actionDay: number | null = null;
                        const dateStr = String(parsedResponse.action.date || '').trim();

                        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
                            const [y, m, d] = dateStr.split('-').map(Number);
                            actionYear = y;
                            actionMonth = m;
                            actionDay = d;
                        } else {
                            const parts = dateStr.split(/[./-]/);
                            if (parts.length === 3) {
                                const d = parseInt(parts[0], 10);
                                const m = parseInt(parts[1], 10);
                                const y = parseInt(parts[2], 10);
                                if (!isNaN(d) && !isNaN(m) && !isNaN(y) && y >= 2000 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
                                    actionYear = y;
                                    actionMonth = m;
                                    actionDay = d;
                                }
                            }
                        }

                        if (!actionYear || !actionMonth || !actionDay) {
                            throw new Error(`Unrecognized date format: ${dateStr}`);
                        }

                        const normalizedIso = `${actionYear}-${String(actionMonth).padStart(2, '0')}-${String(actionDay).padStart(2, '0')}`;
                        if (normalizedIso > todayISO) {
                            console.warn(`Attempted to log future date: ${normalizedIso} (today: ${todayISO}). Blocking action.`);
                        } else {
                            const actionDate = new Date(Date.UTC(actionYear, actionMonth - 1, actionDay, 12, 0, 0, 0));
                            const { logPeriodToFirestoreServer } = await import('@/lib/firebase/cycle-server');
                            await logPeriodToFirestoreServer(verifiedUid, actionDate);
                            console.log('Server-side period logging successful');
                        }
                    } catch (err) {
                        console.error('Error executing server-side action:', err);
                    }
                }
            }

            // VALIDATE RECOMMENDATIONS
            if (parsedResponse.recommendations) {
                parsedResponse.recommendations = parsedResponse.recommendations.filter(rec =>
                    rec.title && rec.title.trim() !== '' &&
                    rec.slug && rec.slug.trim() !== '' &&
                    rec.reason && rec.reason.trim() !== ''
                );
            }

        } catch (e) {
            console.warn('Failed to parse JSON response, using fallback. Raw text:', text);
            // Fallback: use the text as answer, but try to clean it up if it looks like JSON
            let fallbackText = text;
            // If it starts with ```json, remove it for display
            fallbackText = fallbackText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();

            // Try to extract just the "answer" field using regex if JSON parse failed
            const answerMatch = fallbackText.match(/"answer"\s*:\s*"([^"]*)"/);
            if (answerMatch && answerMatch[1]) {
                fallbackText = answerMatch[1]
                    .replace(/\\n/g, '\n')
                    .replace(/\\"/g, '"')
                    .replace(/\\\//g, '/'); // Unescape forward slashes for links
            }

            parsedResponse = {
                answer: fallbackText,
                followUpQuestions: undefined,
            };
        }

        // LOGGING TO FIRESTORE (Admin AI Insights)
        try {
            await dbAdmin.collection('ai_logs').add({
                timestamp: FieldValue.serverTimestamp(),
                userId: verifiedUid || 'anonymous',
                question: input.question,
                answer: parsedResponse.answer,
                action: parsedResponse.action || null,
                language: input.language,
                model: MODEL_NAME,
            });
            console.log('AI interaction logged to Firestore');
        } catch (logError) {
            console.error('Failed to log AI interaction:', logError);
            // Do not throw, just log the error so the user still gets their answer
        }

        return parsedResponse;

    } catch (error: any) {
        console.error('Error in runConversationalAgentV2:', error);

        const fallbackErrors: Record<ConversationalAgentInput['language'], string> = {
            'se-lat': `Trenutno nisam u mogućnosti da obradim Vaše pitanje. Molimo pokušajte ponovo za nekoliko trenutaka ili pozovite ordinaciju na ${CLINIC_TRUTH.phones.primaryDisplay}.`,
            se: `Тренутно нисам у могућности да обрадим Ваше питање. Молимо покушајте поново за неколико тренутака или позовите ординацију на ${CLINIC_TRUTH.phones.primaryDisplay}.`,
            en: `I am currently unable to process your question. Please try again shortly or call the clinic at ${CLINIC_TRUTH.phones.primaryDisplay}.`,
            ru: `В данный момент я не могу обработать ваш вопрос. Пожалуйста, попробуйте снова через несколько минут или позвоните в клинику по номеру ${CLINIC_TRUTH.phones.primaryDisplay}.`,
        };

        return {
            answer: fallbackErrors[input.language] || fallbackErrors['se-lat'],
            followUpQuestions: undefined,
        };
    }
}
