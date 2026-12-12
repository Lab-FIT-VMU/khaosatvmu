FROM mcr.microsoft.com/dotnet/sdk:10.0.405 AS build
WORKDIR /src

COPY ["API/API.csproj", "API/"]
COPY ["Application/Application.csproj", "Application/"]
COPY ["Domain/Domain.csproj", "Domain/"]
COPY ["Infrastructure/Infrastructure.csproj", "Infrastructure/"]
RUN dotnet restore "API/API.csproj"

COPY . .
RUN dotnet publish "API/API.csproj" -c Release -o /app/publish --no-restore

FROM mcr.microsoft.com/dotnet/aspnet:10.0.16 AS final
RUN apt-get update -o APT::Update::Error-Mode=any \
    && apt-get upgrade -y --no-install-recommends \
    && dpkg --compare-versions "$(dpkg-query -W -f='${Version}' libc6)" ge 2.39-0ubuntu8.13 \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
EXPOSE 8080
COPY --from=build /app/publish .

ARG APP_UID=64198
ENV APP_UID=${APP_UID}

# Ảnh của phiếu khảo sát (logo, ảnh bìa) nằm ngoài cơ sở dữ liệu. Tạo sẵn thư mục và
# trao quyền cho người chạy ứng dụng: ổ đĩa gắn vào đúng chỗ này thừa hưởng quyền của
# thư mục có sẵn trong ảnh, còn để Docker tự tạo thì thư mục thuộc root và ứng dụng
# chạy bằng tài khoản thường không ghi được.
RUN mkdir -p /app/App_Data/survey-form-assets && chown -R "$APP_UID" /app/App_Data \
    && install -d -m 0700 -o "$APP_UID" /app/App_Data/data-protection-keys

USER $APP_UID

ENTRYPOINT ["dotnet", "API.dll"]
