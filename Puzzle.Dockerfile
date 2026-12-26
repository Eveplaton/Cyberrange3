FROM python:3.13-alpine
ARG PUZZLE
ENV PUZZLE=$PUZZLE
COPY --chmod=0444 backend/puzzle.py /puzzle.py
USER 10001
ENTRYPOINT ["python","-B","/puzzle.py"]

