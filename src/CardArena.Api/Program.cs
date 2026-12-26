using System.Text.Json.Serialization;
using CardArena.Api.Hubs;
using CardArena.Api.Serialization;
using CardArena.Api.Services;
using CardArena.Bots.Bura;
using CardArena.Engines.Bura;

const string FrontendCorsPolicy = "FrontendCors";

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.Converters.Add(new JsonStringEnumConverter());
    options.SerializerOptions.Converters.Add(new GamePublicViewJsonConverter());
});

builder.Services.AddSignalR()
    .AddJsonProtocol(options =>
    {
        options.PayloadSerializerOptions.Converters.Add(new JsonStringEnumConverter());
        options.PayloadSerializerOptions.Converters.Add(new GamePublicViewJsonConverter());
    });

builder.Services.AddSingleton<BuraEngine>();
builder.Services.AddSingleton<BuraBotStrategy>();
builder.Services.AddSingleton<IBuraTableService, BuraTableService>();

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:5173"];

builder.Services.AddCors(options =>
{
    options.AddPolicy(
        FrontendCorsPolicy,
        policy => policy
            .WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials());
});

var app = builder.Build();

app.UseCors(FrontendCorsPolicy);

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    service = "CardArena.Api",
    timestampUtc = DateTimeOffset.UtcNow,
}));

app.MapHub<GameHub>("/hubs/game");

app.Run();
