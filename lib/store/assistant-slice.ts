import { createSlice, PayloadAction } from '@reduxjs/toolkit';

export type AssistantMessage = { role: 'user' | 'assistant'; content: string };
export type AssistantChange = { operation: 'create' | 'update' | 'delete'; section: string; id?: string | null; fields: Record<string, unknown> };
export type AssistantPendingAction = { summary: string; changes: AssistantChange[] };
export type AssistantMode = 'portfolio' | 'general';
export type AssistantState = { messages: AssistantMessage[]; pending: AssistantPendingAction | null; mode: AssistantMode };

export const assistantWelcome: AssistantMessage = { role: 'assistant', content: 'I’m ready to help manage your portfolio. Ask me to update your profile, projects, tools, experience, skills, education, wallpapers, or videos. I will show proposed changes before saving them.' };

const initialState: AssistantState = { messages: [assistantWelcome], pending: null, mode: 'portfolio' };

const assistantSlice = createSlice({
  name: 'assistant',
  initialState,
  reducers: {
    addAssistantMessage: (state, action: PayloadAction<AssistantMessage>) => {
      state.messages = [...state.messages, action.payload].slice(-40);
    },
    setAssistantPending: (state, action: PayloadAction<AssistantPendingAction | null>) => {
      state.pending = action.payload;
    },
    setAssistantMode: (state, action: PayloadAction<AssistantMode>) => {
      state.mode = action.payload;
    },
    hydrateAssistant: (_state, action: PayloadAction<AssistantState>) => action.payload,
    clearAssistantHistory: state => ({ ...initialState, mode: state.mode })
  }
});

export const { addAssistantMessage, setAssistantPending, setAssistantMode, hydrateAssistant, clearAssistantHistory } = assistantSlice.actions;
export default assistantSlice.reducer;
