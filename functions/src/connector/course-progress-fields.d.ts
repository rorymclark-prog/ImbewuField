// Only the enrolment calculator imports this type in Functions. The app's
// complete database module pulls browser-only device stores into the build.
// The app's typecheck compares this projection against the database row.
export interface CourseProgress {
  id: string;
  profile_id: string;
  module: string;
  done: boolean;
}
