export type ProjectStatus = "planned" | "ongoing" | "delayed" | "completed";
export type ConcernStatus = "queued" | "under_review" | "responded" | "resolved" | "closed";
export interface ProgressUpdate { id: string; date: string; note: string; percent_complete: number; photo_url?: string; posted_by: string; }
export interface DocumentRef { id: string; title: string; type: "pdf" | "image" | "other"; url: string; uploaded_on: string; }
export interface Project { id: string; name: string; description: string; category: string; purok_or_location_name: string; latitude: number; longitude: number; budget_allocated: number; budget_spent: number; start_date: string; target_end_date: string; status: ProjectStatus; updates: ProgressUpdate[]; documents: DocumentRef[]; }
export interface BudgetRecord { id: string; fiscal_year: number; category: string; allocated: number; spent: number; description: string; documents: DocumentRef[]; }
export interface OfficialResponse { id: string; date: string; message: string; responder_name: string; responder_role: string; }
export interface Concern { id: string; type: "suggestion" | "problem_report" | "question" | "petition"; title: string; message: string; related_project_id?: string; submitted_by_name?: string; submitted_on: string; status: ConcernStatus; queue_position: number; responses: OfficialResponse[]; petition_supporters: number; }

