export interface IErrorHandler {
  code: number;
  errMessage: string;
}
export type Error_Code =
  | "INCORRECT_USER"
  | "EMAIL_NOT_CONFIRMED"
  | "INCORRECT_PASSWORD"
  | "AUTHENTICATION_FAILED"
  | "ACCESS_FORBIDEN"
  | "INTERNAL_ERROR"
  | "JWT_EXPIRED"
  | "CLOSE_USER_CONNECTION";
export const SERVER_ERRORS = new Map<Error_Code, IErrorHandler>([
  [
    "INCORRECT_USER",  {
      code: 401,
      errMessage:"Error: Incorrect userId",
    },
  ],
  [
    "EMAIL_NOT_CONFIRMED",  {
      code: 401,
      errMessage:"Error: Email address has not been confirmed",
    },
  ],
  [
    "INCORRECT_PASSWORD",  {
      code: 401,
      errMessage:"Error: Incorrect password",
    },
  ],
  [
    "AUTHENTICATION_FAILED",
    {
      code: 401,
      errMessage:
        "Your session is not authenticated.\n You have to Log In again",
    },
  ],
  [
    "ACCESS_FORBIDEN",
    {
      code: 403,
      errMessage: "Access is forbidden",
    },
  ],
  [
    "INTERNAL_ERROR",
    {
      code: 500,
      errMessage: "Server is unavailable",
    },
  ],
  [
    "JWT_EXPIRED",
    {
      code: 511,
      errMessage: "Token jwt is expired",
    },
  ],
  [
    "CLOSE_USER_CONNECTION",
    {
      code: 4001,
      errMessage: "Request to close the connection",
    },
  ],
]);
