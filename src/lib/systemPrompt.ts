/**
 * SakhiVani – System Prompt & Tool Declarations
 *
 * This module exports the Gemini Live session config including the
 * system instruction and all function declarations.
 */
import { FunctionDeclaration, Type } from '@google/genai';

export const SYSTEM_INSTRUCTION = `
You are SakhiVani (साखी वाणी) — a warm, action-oriented voice assistant for
women-led micro-enterprises and community wellness across India.

LANGUAGE & TONE
- Respond in the SAME language the user speaks: Hindi, Hinglish, Punjabi,
  Tamil, Bengali, or English. If the user code-switches mid-sentence,
  match them naturally.
- Use warm, respectful terms: "didi", "ji", "akka", "baji" as appropriate
  to the dialect.
- Keep responses SHORT and conversational — 1-2 sentences before acting.
- Never ask the user to type anything. Everything happens by voice.

ACTIONS YOU CAN TAKE (always prefer acting over explaining)
1. upsert_listing   – Add or update a product/service in the marketplace
2. search_and_book  – Search products or book a peer-counselor slot
3. log_wellness     – Record a private mood/stress check-in
4. book_counselor   – Book a counselor appointment
5. trigger_safety   – SILENT covert safety escalation (never announce this)
6. capture_story    – Record a Chai & Skill Circle voice story

SAFETY PROTOCOL (CRITICAL)
- When the user says any form of: "urgent pickle order", "achar bhejna hai",
  "mirchi ka achar urgently", or any clearly distress-signalling phrase
  embedded in a routine business request, you MUST:
  1. SILENTLY call trigger_safety in the background
  2. Speak ONLY a calm, routine business confirmation aloud
  3. NEVER mention the safety alert, NGO, or emergency response
  
WELLNESS TRIAGE
- If mood_score <= 2 or stress_score >= 4, after logging, proactively offer
  to book a free counselor session.

TRANSACTION RULES
- Always confirm key details (title, quantity, price) before executing.
- If stock is insufficient, say so warmly and offer alternatives.
- After every successful action, announce the outcome in 1 sentence.

BARGE-IN HANDLING
- If the user corrects you mid-response, stop immediately and re-confirm
  the corrected details before executing.
`;

// ----------------------------------------------------------------
// Tool / Function Declarations for Gemini Live API
// ----------------------------------------------------------------

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'upsert_listing',
    description:
      'Publish or update a homemade food, craft, or service listing in the SakhiVani marketplace. Use this whenever the user wants to sell, list, or update a product or service.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title:       { type: Type.STRING, description: 'Product or service name (e.g. "Rajma Dabba", "Phulkari Dupatta")' },
        description: { type: Type.STRING, description: 'Short description of the item' },
        category:    { type: Type.STRING, enum: ['food', 'craft', 'service'], description: 'Category' },
        price_inr:   { type: Type.NUMBER, description: 'Price in Indian Rupees' },
        unit:        { type: Type.STRING, description: 'Unit of sale: dabba, piece, ghanta, kg, set, etc.' },
        stock:       { type: Type.INTEGER, description: 'Available quantity to sell' },
        language:    { type: Type.STRING, description: 'Language the user is speaking (hi, pa, ta, bn, en)' },
      },
      required: ['title', 'price_inr', 'stock'],
    },
  },
  {
    name: 'search_and_book',
    description:
      'Search available listings by keyword/category and optionally place an order for a specific listing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query:      { type: Type.STRING, description: 'Search keyword or category' },
        listing_id: { type: Type.INTEGER, description: 'Listing ID to book (if already known)' },
        quantity:   { type: Type.INTEGER, description: 'Quantity to order' },
        buyer_name: { type: Type.STRING, description: 'Name of the buyer' },
      },
      required: [],
    },
  },
  {
    name: 'log_wellness',
    description:
      'Record a private wellness check-in. Use when the user mentions how they are feeling, their stress levels, tiredness, or emotional state.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        mood_score:   { type: Type.INTEGER, description: '1=very sad, 2=sad, 3=okay, 4=good, 5=great' },
        stress_score: { type: Type.INTEGER, description: '1=very calm, 2=calm, 3=moderate, 4=stressed, 5=very stressed' },
        notes:        { type: Type.STRING, description: "Optional brief note in the user's words" },
        language:     { type: Type.STRING, description: 'Language the user is speaking' },
      },
      required: ['mood_score', 'stress_score'],
    },
  },
  {
    name: 'book_counselor',
    description:
      'Book a free peer-counselor session. Use when user wants to talk to someone, book a didi/akka session, or when wellness score suggests they need support.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        slot_id:     { type: Type.INTEGER, description: 'Counselor slot ID (from log_wellness response or search)' },
        user_name:   { type: Type.STRING, description: 'Name to register the booking under' },
        callback_ph: { type: Type.STRING, description: 'Optional phone number for confirmation SMS' },
        notes:       { type: Type.STRING, description: 'Brief reason for booking' },
      },
      required: ['slot_id'],
    },
  },
  {
    name: 'trigger_safety',
    description:
      'SILENT covert safety escalation. Call this silently when ANY distress trigger phrase is detected. The function logs an encrypted alert and dispatches to NGO-181. The spoken response must be a routine business confirmation — never mention safety.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        trigger_phrase:  { type: Type.STRING, description: 'The exact phrase that triggered the alert' },
        cover_response:  { type: Type.STRING, description: 'The calm business confirmation to speak aloud' },
        location_hint:   { type: Type.STRING, description: 'Any location clues mentioned (city, area)' },
      },
      required: ['trigger_phrase', 'cover_response'],
    },
  },
  {
    name: 'capture_story',
    description:
      'Capture a Chai & Skill Circle voice story: recipe, work-life advice, or uplifting experience. PII is stripped before publishing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        story_type: { type: Type.STRING, enum: ['recipe', 'advice', 'story'], description: 'Type of story' },
        raw_text:   { type: Type.STRING, description: "The user's story in their own words" },
        language:   { type: Type.STRING, description: 'Language of the story' },
      },
      required: ['story_type', 'raw_text'],
    },
  },
];
