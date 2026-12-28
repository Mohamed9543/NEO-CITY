from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .api.routes import VERSION, public, router

# The service is internal: only the API calls it, so no interactive docs and no CORS.
app = FastAPI(title="NEO CITY simulation service", version=VERSION, docs_url=None, redoc_url=None, openapi_url=None)
app.include_router(public)
app.include_router(router)


@app.exception_handler(RequestValidationError)
async def invalid(_request: Request, error: RequestValidationError):
    first = error.errors()[0]
    return JSONResponse({"detail": f"{'.'.join(map(str, first['loc'][1:]))}: {first['msg']}"}, status_code=422)
