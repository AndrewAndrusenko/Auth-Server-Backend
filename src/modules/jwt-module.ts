import { ENVIRONMENT } from "../environment/environment";
import { JwtPayload, sign, verify } from "jsonwebtoken";
import {
  bindNodeCallback,
  catchError,
  EMPTY,
  forkJoin,
  from,
  map,
  Observable,
  of,
  switchMap,
  tap,
  throwError,
} from "rxjs";
import {
  IJWTInfo,
  IJWTPayload,
  IJWTInfoToken,
  serializeOptions,
  IRefreshDelete,
} from "../types/shared-models";
import { NextFunction, Request, Response } from "express";
import { JSONCookies } from "cookie-parser";
import { serialize } from "cookie";
import { redisClientAuth } from "./redis-module";
import { ACCESS_ROUTES_ROLES } from "../types/access-roles-model";
import { basename } from "path";
import { CustomLogger, IInfoLogMessage, loggerPino } from "./logger-module";
import { AppError } from "../utils/app-error";
const redisStore = new redisClientAuth();
redisStore
  .init()
  .pipe(
    catchError((err) => {
      localLogger.error({ fn: "redisStore.init()", msg: err.code });
      return EMPTY;
    }),
  )
  .subscribe();

const localLogger: CustomLogger = loggerPino.child({
  ml: basename(__filename),
});

function issueAccessJWT(jwtInfo: IJWTInfo): Observable<string> {
  return from(
    new Promise<string>((resolve, reject) => {
      try {
        resolve(
          sign(
            jwtInfo,
            ENVIRONMENT.JWT.JWT_SECRET,
            ENVIRONMENT.JWT.JWT_SETTINGS,
          ),
        );
      } catch (error) {
        reject(error);
      }
    }),
  );
}
function issueRefreshJWT(jwtInfo: IJWTInfo): Observable<string> {
  return from(
    new Promise<string>((resolve, reject) => {
      try {
        resolve(
          sign(
            jwtInfo,
            ENVIRONMENT.JWT.JWT_REFRESH_SECRET,
            ENVIRONMENT.JWT.JWT_SETTINGS_SECRET,
          ),
        );
      } catch (error) {
        reject(error);
      }
    }),
  );
}
export function jwtSetAll(jwtInfo: IJWTInfo): Observable<IJWTInfoToken> {
  return forkJoin({
    jwt: issueAccessJWT(jwtInfo),
    refreshToken: issueRefreshJWT(jwtInfo),
    jwtInfo: of(jwtInfo),
  }).pipe(
    catchError((err) => {
      localLogger.error({
        fn: "jwtSet",
        user: jwtInfo.userId,
        msg: err.message,
      });
      return of({ jwt: "", refreshToken: "", jwtInfo: jwtInfo });
    }),
  );
}
export function jwtSetAccessToken(
  jwtInfo: IJWTInfo,
): Observable<Omit<IJWTInfoToken, "refreshToken">> {
  return forkJoin({
    jwt: issueAccessJWT(jwtInfo),
    jwtInfo: of(jwtInfo),
  }).pipe(
    catchError((err) => {
      localLogger.error({
        fn: "jwtSet",
        user: jwtInfo.userId,
        msg: err.message,
      });
      return of({ jwt: "", refreshToken: "", jwtInfo: jwtInfo });
    }),
  );
}

export function verifyAccess(req: Request, res: Response, next: NextFunction) {
  verifyJWT(String(JSONCookies(req.cookies)["A3_AccessToken"]), res, req, next);
}
function verifyJWT(
  accessToken: string,
  res: Response,
  req: Request,
  next: NextFunction,
) {
  const verifyFn = (
    token:string,
    secret:string,
    cb: (err:any, decoded:any) => void
  ) => verify(token, secret, cb) 
  const boundJwtVerify = bindNodeCallback(verifyFn);
  const jwtVerify$ = boundJwtVerify(accessToken, ENVIRONMENT.JWT.JWT_SECRET);
  jwtVerify$
    .pipe(
      map((decoded) => {
        const rolesWithAccess = ACCESS_ROUTES_ROLES.find((el) => el.route === req.originalUrl)?.roles
        if ( rolesWithAccess?.includes((decoded as IJWTPayload).role)) {
          return decoded
        } else {
          const errStack:IInfoLogMessage = {
            fn: "verifyJWT",
            user: (decoded as IJWTPayload).userId,
            route: req.originalUrl,
            msg: "Access is forbidden",
          }
          localLogger.info(errStack);
          throw new AppError("ACCESS_FORBIDEN", false, errStack, "Access is forbidden");
        }     
      }),
      catchError((err) => {
        let errStack:IInfoLogMessage|null = null 
        switch (err?.name) {
          case "TokenExpiredError":
            errStack = {
              fn: "verifyJWT",
              msg: err.message,
              jwt: accessToken.split(".")[2],
            }
            localLogger.info(errStack);
            if (res.headersSent === false) {
              return throwError(() => new AppError('JWT_EXPIRED',false, null, 'Access token is expired'))
            }
          break;
          default:
            errStack = {
              fn: "verifyJWT",
              msg: err.message,
              jwt: accessToken.split(".")[2],
            }
            localLogger.error(errStack);
            if (res.headersSent === false) {
              if (err instanceof AppError) {
                return throwError(() => err)
              } else {
                return throwError(() => new AppError('AUTHENTICATION_FAILED',false, errStack, `${err?.name} : ${err.message}`))
              }
            }
            break;
        }
        return EMPTY;
      }),
    )
    .subscribe({
      next:(userData) => {
        (req as any).user = userData as JwtPayload;
        next();
      },
      error: (appErr) => next(appErr)
    });
}

export function refreshTokenFn(req: Request, res: Response, next:NextFunction) {
  let refreshToken = String(JSONCookies(req.cookies)["A3_RefreshToken"]);
  const verifyFn = (
    token:string,
    secret:string,
    cb: (err:any, decoded:any) => void
  ) => verify(token, secret, cb)
  const boundJwtVerify = bindNodeCallback(verifyFn);
  boundJwtVerify(refreshToken, ENVIRONMENT.JWT.JWT_REFRESH_SECRET)
    .pipe(
      switchMap((jwtInfo) =>
        redisStore.getRefreshToken((jwtInfo as IJWTInfo).userId).pipe(
          switchMap((jwtInfoToken) => {
            if (jwtInfoToken?.refreshToken === refreshToken) {
              return of(jwtInfo);
            } else {
              let errMsg = `refreshToken has not been found/not matched.`;
              const errorStack:IInfoLogMessage = {
                fn: "refreshTokenFunc",
                user: (jwtInfo as IJWTInfo).userId,
                msg: `${errMsg} Redis:${jwtInfoToken?.refreshToken} User: ${refreshToken}`,
              }
              localLogger.error(errorStack);
              return throwError(() => new AppError("AUTHENTICATION_FAILED", false, errorStack, errMsg))
            }
          }),
          catchError((e) => {
            return throwError(() => e);
          }),
        ),
      ),
      tap((jwtInfo) =>
        localLogger.info({
          fn: "refreshTokenFunc",
          msg: "New token is issued",
          user: (jwtInfo as IJWTInfo).userId,
        }),
      ),
      switchMap((jwtInfo) =>
        jwtSetAccessToken({
          _id: (jwtInfo as IJWTInfo)._id,
          userId: (jwtInfo as IJWTInfo).userId,
          role: (jwtInfo as IJWTInfo).role,
        }),
      ),
      tap(
        (jwtInfoToken) => (res = setCookiesJWT_Tokens(res, jwtInfoToken.jwt)),
      ),
      switchMap((jwtInfoToken) =>
        of({ response: res, jwtInfoToken: jwtInfoToken }),
      ),
      catchError((err) => {
        if (err instanceof AppError) {
          return throwError(() => err)
        } else {
          return throwError(() => new AppError("AUTHENTICATION_FAILED", false, err, `${err?.name} : ${err.message}`))
        }
      }),
    )
    .subscribe({
      next: (data) => res.send(data.jwtInfoToken.jwtInfo),
      error: (err) => next(err)
    })
}
export function saveRefreshToStore(
  jwtInfoToken: IJWTInfoToken,
): Observable<IJWTInfoToken> {
  return redisStore.saveRefresh(jwtInfoToken).pipe(
    catchError((err) => {
      localLogger.error({
        fn: "saveRefreshToStore",
        user: jwtInfoToken.jwtInfo?.userId,
        msg: err.message,
      });
      return of(jwtInfoToken);
    }),
  );
}
export function getAllRefreshToStore(
  req: Request,
  res: Response,
): Observable<{ userId: string; data: string }[]> {
  return redisStore.gelAllRefreshTokens().pipe(
    catchError((err) => {
      localLogger.error({ fn: "gelAllRefreshTokens", msg: err.message });
      return throwError(() => err);
    }),
  );
}
export function deleteRefreshToken(
  req: Request,
  res: Response,
): Observable<IRefreshDelete> {
  return redisStore.removeRefreshToken(req.body.userId).pipe(
    tap((deleted) =>
      localLogger.info({
        fn: "deleteRefreshToken",
        user: req.body.userId,
        msg: deleted.deleted ? "success" : "fail",
      }),
    ),
    catchError((err) => {
      localLogger.error({
        fn: "deleteRefreshToken",
        user: req.body.userId,
        msg: err.message,
      });
      err.module = "JWT";
      return throwError(() => err);
    }),
  );
}
export function setCookiesJWT_Tokens(
  res: Response,
  accessToken: string,
  refreshToken?: string,
): Response {
  clearCookiesJWTTokens(res, refreshToken != undefined);
  return res.setHeader(
    "Set-Cookie",
    refreshToken
      ? [
          serialize("A3_AccessToken", accessToken, serializeOptions),
          serialize("A3_RefreshToken", refreshToken, serializeOptions),
        ]
      : [serialize("A3_AccessToken", accessToken, serializeOptions)],
  );
}
export function clearCookiesJWTTokens(
  res: Response,
  refreshClear: boolean = true,
): Response {
  res.clearCookie("A3_AccessToken", {
    httpOnly: true,
    domain: "euw.devtunnels.ms",
  });
  res.clearCookie("A3_RefreshToken", {
    httpOnly: true,
    domain: "euw.devtunnels.ms",
  });
  return res;
}
