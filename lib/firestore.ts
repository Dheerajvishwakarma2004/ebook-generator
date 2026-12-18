// Facade with the original export names. Dispatches to the active backend
// (see lib/backend/provider.ts). The file name is historical.
import { getDataBackend } from './backend'
import type { DataBackend } from './backend/types'

export type { RevenueSummary } from './backend/shared'

const d = () => getDataBackend()

export const getPublishedTemplates: DataBackend['getPublishedTemplates'] = (...a) => d().getPublishedTemplates(...a)
export const getUserTemplates: DataBackend['getUserTemplates'] = (...a) => d().getUserTemplates(...a)
export const getTemplate: DataBackend['getTemplate'] = (...a) => d().getTemplate(...a)
export const createTemplate: DataBackend['createTemplate'] = (...a) => d().createTemplate(...a)
export const updateTemplate: DataBackend['updateTemplate'] = (...a) => d().updateTemplate(...a)
export const publishTemplate: DataBackend['publishTemplate'] = (...a) => d().publishTemplate(...a)
export const unpublishTemplate: DataBackend['unpublishTemplate'] = (...a) => d().unpublishTemplate(...a)
export const deleteTemplate: DataBackend['deleteTemplate'] = (...a) => d().deleteTemplate(...a)
export const getTemplatesLibrary: DataBackend['getTemplatesLibrary'] = (...a) => d().getTemplatesLibrary(...a)
export const getUserRevenueSummary: DataBackend['getUserRevenueSummary'] = (...a) => d().getUserRevenueSummary(...a)
export const createUserProject: DataBackend['createUserProject'] = (...a) => d().createUserProject(...a)
export const getUserProjects: DataBackend['getUserProjects'] = (...a) => d().getUserProjects(...a)
export const updateUserProject: DataBackend['updateUserProject'] = (...a) => d().updateUserProject(...a)
export const getUserProject: DataBackend['getUserProject'] = (...a) => d().getUserProject(...a)
export const deleteUserProject: DataBackend['deleteUserProject'] = (...a) => d().deleteUserProject(...a)
export const saveUserDraft: DataBackend['saveUserDraft'] = (...a) => d().saveUserDraft(...a)
export const getUserDraft: DataBackend['getUserDraft'] = (...a) => d().getUserDraft(...a)
export const clearUserDraft: DataBackend['clearUserDraft'] = (...a) => d().clearUserDraft(...a)
export const createSuggestion: DataBackend['createSuggestion'] = (...a) => d().createSuggestion(...a)
export const getTemplateSuggestions: DataBackend['getTemplateSuggestions'] = (...a) => d().getTemplateSuggestions(...a)
export const getMySuggestions: DataBackend['getMySuggestions'] = (...a) => d().getMySuggestions(...a)
export const getPendingSuggestionCounts: DataBackend['getPendingSuggestionCounts'] = (...a) =>
  d().getPendingSuggestionCounts(...a)
export const resolveSuggestion: DataBackend['resolveSuggestion'] = (...a) => d().resolveSuggestion(...a)
