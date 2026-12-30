export const LOCKED_STATUSES = ["SUBMITTED", "ACCEPTED", "REJECTED"]; //not DECLINED, because after declining talent can change their mind and mark as interested again; then, if casting approves, talent is once more invited

// talents are never told about rejections
export const publicStatus = (status) => (status === "REJECTED" ? "SUBMITTED" : status);

/*
  INTERESTED //talent can apply to a casting they didn't match with if client approves --> invited
  INVITED // automatically by matching
  DECLINED //talent declined the client's AUTOMATIC BY MATCHING invitation
  SUBMITTED //talent submitted
  REJECTED // final - client didn't hire the talent
  ACCEPTED //final - role landed
*/