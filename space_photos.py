"""空間照片的上傳檢查與儲存。"""
from typing import Annotated

from fastapi import HTTPException, UploadFile
from pydantic import BaseModel, Field

MAX_PHOTOS = 6
MAX_PHOTO_BYTES = 5 * 1024 * 1024
PhotoId = Annotated[int, Field(strict=True, gt=0, le=2**63 - 1)]


class PhotoSelection(BaseModel):
    original_photo_ids: list[PhotoId] = Field(max_length=MAX_PHOTOS)
    photo_order: list[PhotoId | None] = Field(max_length=MAX_PHOTOS)


def read_photo(upload: UploadFile) -> tuple[str, bytes]:
    content = upload.file.read(MAX_PHOTO_BYTES + 1)
    if len(content) > MAX_PHOTO_BYTES:
        raise HTTPException(413, "每張照片最多 5 MB\nEach photo must be 5 MB or smaller.")
    # 依檔案內容判斷格式，瀏覽時一律使用判斷出的 MIME 類型。
    if content.startswith(b"\xff\xd8\xff") and content.endswith(b"\xff\xd9"):
        return "image/jpeg", content
    if (content.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
            and content.endswith(b"\x00\x00\x00\x00IEND\xaeB\x60\x82")):
        return "image/png", content
    if (content.startswith(b"RIFF") and int.from_bytes(content[4:8], "little") == len(content) - 8
            and content[8:12] == b"WEBP" and content[12:16] in (b"VP8 ", b"VP8L", b"VP8X")):
        return "image/webp", content
    raise HTTPException(422, "請選擇有效的 JPG、PNG 或 WebP 照片\nChoose a valid JPG, PNG or WebP photo.")


def validate_photo_selection(selection: PhotoSelection, uploads: list[UploadFile]) -> list[tuple[str, bytes]]:
    retained = [photo_id for photo_id in selection.photo_order if photo_id is not None]
    if (len(retained) != len(set(retained)) or not set(retained).issubset(selection.original_photo_ids)
            or selection.photo_order.count(None) != len(uploads)):
        raise HTTPException(422, "照片清單格式不正確\nInvalid photo selection.")
    return [read_photo(upload) for upload in uploads]


def save_photos(cursor, space_id: int, selection: PhotoSelection, uploads: list[tuple[str, bytes]]) -> None:
    # 空間已在同一個交易中新增或更新，任何同時儲存的請求會等待該列的鎖。
    cursor.execute(
        "SELECT photo_id FROM space_photos WHERE space_id = %s ORDER BY position, photo_id",
        (space_id,),
    )
    if [row["photo_id"] for row in cursor.fetchall()] != selection.original_photo_ids:
        raise HTTPException(409, "照片已被修改，請重新載入空間後再編輯\nPhotos have changed. Reload the space and try again.")
    retained = [photo_id for photo_id in selection.photo_order if photo_id is not None]
    cursor.execute(
        "DELETE FROM space_photos WHERE space_id = %s AND NOT (photo_id = ANY(%s))",
        (space_id, retained),
    )
    new_photos = iter(uploads)
    for position, photo_id in enumerate(selection.photo_order):
        if photo_id is None:
            media_type, content = next(new_photos)
            cursor.execute(
                "INSERT INTO space_photos (space_id, position, media_type, content) VALUES (%s, %s, %s, %s)",
                (space_id, position, media_type, content),
            )
        else:
            cursor.execute(
                "UPDATE space_photos SET position = %s WHERE space_id = %s AND photo_id = %s AND position <> %s",
                (position, space_id, photo_id, position),
            )
